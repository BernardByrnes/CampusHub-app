/** Local illustration only, not persisted U2 attainment/reward authority. */
export const PROVISIONAL_PLAY_LEVELS=[0,50,150,300,600] as const;
export function provisionalPlayLevel(totalXp:number){
 if(!Number.isSafeInteger(totalXp))return null;
 const current=Math.max(0,totalXp);
 const index=PROVISIONAL_PLAY_LEVELS.findLastIndex(t=>current>=t);
 if(index<0)return null;
 return {level:index+1,currentThreshold:PROVISIONAL_PLAY_LEVELS[index]!,
   nextThreshold:PROVISIONAL_PLAY_LEVELS[index+1]??null,
   remaining:PROVISIONAL_PLAY_LEVELS[index+1]===undefined?null:PROVISIONAL_PLAY_LEVELS[index+1]!-current};
}
