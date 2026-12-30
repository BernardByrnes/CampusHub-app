import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import tokens from "./tokens.json";
import {demoEventMedia as media} from "./demo-event-media";

function sources(dir: string, suffix: string): string[] {
  return readdirSync(dir,{withFileTypes:true}).flatMap(entry => {
    const file = join(dir,entry.name);
    return entry.isDirectory() ? sources(file,suffix) : entry.name.endsWith(suffix) ? [file] : [];
  });
}

describe("Campus Print boundaries",()=>{
  it("keeps page styling and reusable controls in the library",()=>{
    const pages=sources("src/app","page.tsx");
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      const code=readFileSync(page,"utf8");
      expect(code,page).not.toMatch(/#[0-9a-f]{6}\b|(?:font|bg|text|border)-\[|style\s*=\s*\{|from ["'][^"']*design\/print/i);
      expect(code,page).not.toMatch(/(?:function|const)\s+(?:Button|Card|Modal|Tabs|Drawer|Toast|Badge|Tooltip|Navbar|CategoryPicker|CampusButton|CampusCard)\b/);
    }
  });
  it("keeps demo media geometry and the local poster in the shared primitives",()=>{
    const sheet=readFileSync("src/components/ui/campus-print-v2/product.css","utf8");
    expect(sheet).toMatch(/\.cp-event-media-cover\s*\{[^}]*aspect-ratio:16\/9/);
    expect(sheet).toMatch(/\.cp-event-media-cover img\s*\{[^}]*object-fit:cover/);
    expect(sheet).toMatch(/\.cp-event-media-detail img\s*\{[^}]*height:auto[^}]*object-fit:contain/);
    const paths=new Set<string>();
    expect(Object.keys(media)).toHaveLength(6);
    for(const entry of Object.values(media))for(const part of [entry.cover,entry.detail]){
      expect(part.src).toMatch(/^\/campus-static\/demo-event-media\/[a-z0-9.-]+\.webp$/);expect(paths.has(part.src)).toBe(false);paths.add(part.src);
      const bytes=readFileSync("public"+part.src);expect(bytes.toString("ascii",0,4)).toBe("RIFF");expect(bytes.toString("ascii",8,12)).toBe("WEBP");
      expect(Math.abs(part.width/part.height-entry.detail.width/entry.detail.height)).toBeLessThan(.004);
    }
    expect(paths.size).toBe(12);
    expect(readFileSync("src/components/ui/learner-surface-header.tsx","utf8")).toContain("<CampusIdentity label={campusLabel}/>");
  });
  it("keeps local palettes, movement and spacing in sync with the portable values",()=>{
    const css=readFileSync("src/components/ui/campus-print-v2/tokens.css","utf8");
    const [light,dark]=css.split('[data-theme="dark"]');
    for (const [palette,sheet] of [[tokens.light,light],[tokens.dark,dark]] as const) {
      for (const [key,value] of Object.entries(palette)) expect(sheet).toContain("--cp-"+key+": "+value+";");
    }
    for (const [key,value] of Object.entries(tokens.motion.ms)) expect(css).toContain("--cp-"+key+": "+value+"ms;");
    for (const [key,value] of Object.entries(tokens.spaceRem)) expect(css).toContain("--cp-space-"+key+": "+value+"rem;");
    for (const sheet of sources("src",".css")) {
      expect(readFileSync(sheet,"utf8"),sheet).not.toMatch(/(?:linear|conic|radial)-gradient\(|animation(?:-iteration-count)?:[^;{}]*\binfinite\b/);
    }
  });
});
