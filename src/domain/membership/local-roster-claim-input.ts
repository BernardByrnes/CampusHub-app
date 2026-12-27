import {isUuid} from "@/domain/identifiers/uuid";
import {isValidTenantSlug} from "@/domain/tenancy/tenant";
const version=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
export function parseLocalRosterDispute(raw:unknown){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;const a=raw as Record<string,unknown>;
 if(Object.keys(a).length!==4||!["tenant","membershipId","version","confirmation"].every(k=>Object.hasOwn(a,k))||typeof a.tenant!=="string"||!isValidTenantSlug(a.tenant)||!isUuid(a.membershipId)||typeof a.version!=="string"||!version.test(a.version)||!Number.isFinite(Date.parse(a.version))||a.confirmation!=="yes")return null;
 return {tenant:a.tenant,membershipId:a.membershipId,version:a.version};
}
