export type RegistrationInput=
 |{operation:"signup";tenant:string;email:string;password:string}
 |{operation:"verify_request"|"reset_request";email:string}
 |{operation:"verify";token:string}
 |{operation:"reset";token:string;password:string};
export function registrationEmail(value:unknown):string|null{
 if(typeof value!=="string"||value.length>128||/[\u0000-\u001f\u007f]/u.test(value))return null;
 const normalized=value.trim().toLowerCase();
 return /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?@example[.]invalid$/.test(normalized)?normalized:null;
}
export function registrationPassword(value:unknown):string|null{
 if(typeof value!=="string"||value.length<12||value.length>128||/[\u0000-\u001f\u007f]/u.test(value))return null;
 return new TextEncoder().encode(value.normalize("NFKC")).length<=128?value:null;
}
export function parseLocalRegistration(value:unknown):RegistrationInput|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;const r=value as Record<string,unknown>;
 const op=r.operation,keys=op==="signup"?["operation","tenant","email","password"]:op==="verify_request"||op==="reset_request"?["operation","email"]:op==="verify"?["operation","token"]:op==="reset"?["operation","token","password"]:null;
 if(!keys||Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k)))return null;
 if(op==="signup"){
  const email=registrationEmail(r.email),password=registrationPassword(r.password);
  return email&&password&&typeof r.tenant==="string"&&/^registration-(alpha|beta)-[a-f0-9]{16}$/.test(r.tenant)?{operation:op,email,password,tenant:r.tenant}:null;
 }
 if(op==="verify_request"||op==="reset_request"){const email=registrationEmail(r.email);return email?{operation:op,email}:null}
 if(typeof r.token!=="string"||!/^[a-f0-9]{64}$/.test(r.token))return null;
 if(op==="verify")return {operation:op,token:r.token};
 if(op==="reset"){const password=registrationPassword(r.password);return password?{operation:op,token:r.token,password}:null}
 return null;
}
