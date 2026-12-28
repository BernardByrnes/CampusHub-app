export const PROFILE_AVATARS=["book","spark","leaf","compass"] as const;
export const PROFILE_ACCENTS=["campus","forest","plum","amber"] as const;
export type ProfilePreset=Readonly<{avatar:typeof PROFILE_AVATARS[number];accent:typeof PROFILE_ACCENTS[number]}>;
export const DEFAULT_PROFILE_PRESET:ProfilePreset={avatar:"book",accent:"campus"};

/** Cosmetic choices only; malformed or unexpected stored data is ignored. */
export function parseProfilePreset(raw:unknown):ProfilePreset{
  if(typeof raw!=="string"||raw.length>160)return DEFAULT_PROFILE_PRESET;
  try{
    const value=JSON.parse(raw);
    if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).length!==2||
      !PROFILE_AVATARS.includes(value.avatar)||!PROFILE_ACCENTS.includes(value.accent))return DEFAULT_PROFILE_PRESET;
    return {avatar:value.avatar,accent:value.accent};
  }catch{return DEFAULT_PROFILE_PRESET;}
}
