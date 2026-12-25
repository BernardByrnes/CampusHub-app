import "server-only";

import { assuranceAtLeast, parseAssuranceLevel } from "@/domain/authorization/assurance-level";
import { isUuid } from "@/domain/identifiers/uuid";

/** Unexposed synthetic contract only. No production provider, database role,
 * credential adapter, transport or persistence is configured by this module.
 * An actual A3-approved issuer must verify the provider's signed cookie and
 * an exact transaction-compatible authority implementation must recheck after
 * every blocking wait. A TypeScript type or detached read context is not proof. */
type BoundScope = Readonly<{tenantId:string;membershipId:string;identitySubjectId:string}>;
type PrivateCredential = Readonly<{identitySubjectId:string;sessionId:string;token:string}>;
type LockedRequest = Readonly<{scope:BoundScope;credential:PrivateCredential}>;
type SyntheticPorts = Readonly<{
  readVerifiedProviderSession:(headers:Headers)=>Promise<unknown>;
  readLockedCurrentEvidence:(request:LockedRequest)=>Promise<unknown>;
}>;

function record(value:unknown):value is Record<string,unknown>{
  return typeof value==="object"&&value!==null&&!Array.isArray(value);
}
function nonempty(value:unknown):value is string{
  return typeof value==="string"&&value.trim().length>0;
}
function date(value:unknown):value is Date{return value instanceof Date&&Number.isFinite(value.getTime());}
function scopeValid(value:unknown):value is BoundScope{
  return record(value)&&isUuid(value.tenantId)&&isUuid(value.membershipId)&&nonempty(value.identitySubjectId);
}
function credentialOf(value:unknown):PrivateCredential|null{
  if(!record(value)||!record(value.user)||!record(value.session)||
    !nonempty(value.user.id)||value.session.userId!==value.user.id||
    !nonempty(value.session.id)||!nonempty(value.session.token)||value.session.id===value.session.token)return null;
  return Object.freeze({identitySubjectId:value.user.id,sessionId:value.session.id,token:value.session.token});
}
function currentMatches(scope:BoundScope,credential:PrivateCredential,e:unknown):boolean{
  // The verifier must be the actual authorized locked DB operation, not client
  // facts, cached checks, a GUC or arbitrary subject/session IDs. The function
  // validates the proposed minimal return contract; it does not create authority.
  if(!record(e)||e.credentialMatched!==true||e.tenantId!==scope.tenantId||e.membershipId!==scope.membershipId||
    e.identitySubjectId!==scope.identitySubjectId||e.sessionId!==credential.sessionId||
    e.tenantStatus!=="active"||e.membershipStatus!=="verified"||e.module!=="quiz"||e.moduleEnabled!==true||
    typeof e.requiresAccountMfa!=="boolean"||typeof e.accountTwoFactorEnabled!=="boolean"||
    !date(e.sessionCreatedAt)||!date(e.sessionExpiresAt)||!date(e.databaseTime)||
    e.sessionCreatedAt>e.databaseTime||e.sessionExpiresAt<=e.databaseTime)return false;
  const assurance=parseAssuranceLevel(e.assuranceLevel);
  if(!assurance||!assuranceAtLeast(assurance,"L1"))return false;
  // requiresAccountMfa is an independently established whole-account fact
  // across all active university grants, not selected-Tenant role data.
  // A voluntarily enrolled account also retains current-factor verification.
  if(!e.requiresAccountMfa&&!e.accountTwoFactorEnabled)return true;
  return e.accountTwoFactorEnabled&&e.factorVerified===true&&date(e.mfaVerifiedAt)&&
    e.mfaVerifiedAt.getTime()===e.sessionCreatedAt.getTime()&&e.mfaVerifiedAt<=e.databaseTime;
}

/** Test-only injected issuer and verifier. Credential retained in private closure,
 * never a serialized proof property, result DTO, public token, or log. An object
 * from another issuer or fabricated by a caller has no entry in this closure.
 * Real provider / transaction composition is explicitly not implemented here. */
export function createSyntheticStudentQuizSessionContract(ports:SyntheticPorts){
  const privateProofs=new WeakMap<object,PrivateCredential>();
  return Object.freeze({
    async capture(headers:Headers):Promise<object|null>{
      try{
        const credential=credentialOf(await ports.readVerifiedProviderSession(headers));
        if(!credential)return null;
        const proof=Object.freeze(Object.create(null) as object);
        privateProofs.set(proof,credential);
        return proof;
      }catch{return null;}
    },
    async verifyCurrent(proof:unknown,scope:unknown):Promise<boolean>{
      if(!record(proof)||!scopeValid(scope))return false;
      const credential=privateProofs.get(proof);
      if(!credential||scope.identitySubjectId!==credential.identitySubjectId)return false;
      try{
        const boundScope=Object.freeze({tenantId:scope.tenantId,membershipId:scope.membershipId,identitySubjectId:scope.identitySubjectId});
        const evidence=await ports.readLockedCurrentEvidence({scope:boundScope,credential});
        return currentMatches(boundScope,credential,evidence);
      }catch{return false;} // Never return or log provider/query error material.
    },
  });
}
