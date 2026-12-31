import { describe, expect, it } from "vitest";
import { containsWithin, fuzzyContained, normaliseForMatch, normaliseQuote, prepareMatchText } from "./kindleImport";

const SOFT_HYPHEN = String.fromCharCode(173);
const fuzzy = (a: string, b: string, minChars?: number) => fuzzyContained(prepareMatchText(a), prepareMatchText(b), minChars);

describe("normaliseQuote: unchanged by the shared module", () => {
  it("still only does the original cleanup", () => {
    expect(normaliseQuote("  It’s “FINE”\n today… ")).toBe("it's 'fine' today");
    expect(normaliseQuote("a [...] b")).toBe("a [...] b"); // elisions are NOT removed here
    expect(normaliseQuote("one\n- two")).toBe("one - two"); // nor list markers
  });
});

describe("normaliseForMatch", () => {
  it("keeps everything normaliseQuote does", () => {
    expect(normaliseForMatch("  The   Quick\nBrown\tFox  ")).toBe("the quick brown fox");
    expect(normaliseForMatch("It’s “fine” today")).toBe(normaliseForMatch("It's \"fine\" today"));
    expect(normaliseForMatch(`ab${SOFT_HYPHEN}c ${String.fromCharCode(160)}d`)).toBe("abc d");
    expect(normaliseForMatch("—…!")).toBe("");
  });

  it("removes [...], (...), […] and bare ellipses wherever they sit", () => {
    const plain = normaliseForMatch("the keepers trim the lamps");
    expect(normaliseForMatch("the keepers [...] trim the lamps")).toBe(normaliseForMatch("the keepers trim the lamps")); // both sides cleaned
    expect(normaliseForMatch("the [...] keepers trim the lamps")).toBe("the keepers trim the lamps");
    expect(normaliseForMatch("the (...) keepers trim the lamps")).toBe("the keepers trim the lamps");
    expect(normaliseForMatch("the [\u2026] keepers trim the lamps")).toBe("the keepers trim the lamps");
    expect(normaliseForMatch("the \u2026 keepers trim the lamps")).toBe("the keepers trim the lamps");
    expect(normaliseForMatch("the keepers... trim the lamps")).toBe("the keepers trim the lamps");
    expect(plain).toBe("the keepers trim the lamps");
  });

  it("drops a list marker at the start of a line, and one that follows a sentence end", () => {
    expect(normaliseForMatch("Rules:\n- Trim the wick.\n- Check the glass.")).toBe("rules: trim the wick. check the glass");
    expect(normaliseForMatch("Rules:\n\u2022 Trim the wick.\n* Check the glass.")).toBe("rules: trim the wick. check the glass");
    expect(normaliseForMatch("Trim the wick. - Check the glass.")).toBe("trim the wick. check the glass");
  });

  it("does not eat real hyphens, minus signs or dashes inside a sentence", () => {
    expect(normaliseForMatch("a well-known lamp")).toBe("a well-known lamp");
    expect(normaliseForMatch("7 - 3 leaves four")).toBe("7-3 leaves four");
  });

  it("makes the spacing around dashes consistent", () => {
    const tight = normaliseForMatch("the lamp\u2014the real one");
    expect(normaliseForMatch("the lamp \u2014 the real one")).toBe(tight);
    expect(normaliseForMatch("the lamp - the real one")).toBe(tight);
    expect(normaliseForMatch("the lamp\u2013 the real one")).toBe(tight);
  });

  it("joins hyphenated line breaks and soft-hyphen splits", () => {
    expect(normaliseForMatch("the inter-\nnational lanes")).toBe("the international lanes");
    expect(normaliseForMatch("the inter-\r\n  national lanes")).toBe("the international lanes");
    expect(normaliseForMatch(`the lan${SOFT_HYPHEN} tern keepers`)).toBe("the lantern keepers");
    expect(normaliseForMatch(`the lan${SOFT_HYPHEN}tern keepers`)).toBe("the lantern keepers");
    // before a capital letter the break is not joined, but the dash spacing still lines the two forms up
    expect(normaliseForMatch("a long-\nLived keeper")).toBe("a long-lived keeper");
  });
});

describe("fuzzyContained: patterns seen in a real library", () => {
  it("a stray list marker inside the longer text", () => {
    const longer =
      "Keep these rules in mind:\n- Trim the wick before every evening.\n- Check the glass for salt and soot each morning.\n- Log the oil level and the weather at dusk.\n- Never leave the lamp room unattended during a storm.";
    const shorter = "Check the glass for salt and soot each morning. Log the oil level and the weather at dusk.";
    expect(normaliseQuote(longer).includes(normaliseQuote(shorter))).toBe(false); // the old exact check misses it
    expect(normaliseForMatch(longer).includes(normaliseForMatch(shorter))).toBe(true);
    expect(fuzzy(shorter, longer)).toBe(true);
  });

  it("[...] where pieces were joined", () => {
    const longer = "Lanterns outlast almost every other kind of light because [...] the keepers trim them every single evening without fail.";
    const shorter = "Lanterns outlast almost every other kind of light because they are simple and the keepers trim them every single evening without fail.";
    expect(fuzzy(shorter, longer)).toBe(true);
    expect(fuzzy(longer, shorter)).toBe(true); // argument order does not matter
  });

  it("an inserted attribution and small wording changes", () => {
    const shorter = "Calm keepers read the weather before the weather reads them, and never the other way round.";
    const longer =
      "Old Marta Quill said that calm keepers read the weather before the weather reads them, and they never do it the other way round. She wrote it on the lamp room wall.";
    expect(fuzzy(shorter, longer)).toBe(true);
  });

  it("a short line inside a long passage", () => {
    const passage =
      "The night shift begins at dusk. Climb the stairs slowly and carry the spare wicks in the left pocket. Always log the oil level. Then wipe the lens, wind the clockwork, and wait for the first ships to pass the point. If fog rolls in, sound the horn every two minutes until it lifts.";
    expect(fuzzy("Always log the oil level.", passage)).toBe(true);
    expect(fuzzy("Always log the oil leve1.", passage)).toBe(true); // one stray character
  });

  it("a KOReader soft-hyphen split", () => {
    const koreader = `The lan${SOFT_HYPHEN} tern keepers learn pa${SOFT_HYPHEN}tience before they learn any${SOFT_HYPHEN}\nthing else about the sea.`;
    const kindle =
      "At the point station, the lantern keepers learn patience before they learn anything else about the sea, and the sea teaches the rest.";
    expect(fuzzy(koreader, kindle)).toBe(true);
  });
});

describe("fuzzyContained: things that must NOT match", () => {
  const phrase = "patience is a lantern for the long night";

  it("different quotes that share a phrase", () => {
    const a = `Be steady in small things, because ${phrase}, and the keeper who forgets it loses his way before dawn.`;
    const b =
      "Courage is rarely loud and it rarely announces itself. Most harbours were built by people who simply kept going when nobody was looking. They ate badly, slept little and wrote almost nothing down. Even so, " +
      phrase +
      " but it never replaced the wise decision to leave early. The ledgers show that the safest ships were the ones that sailed on time and carried more rope than they needed, which is dull and true.";
    expect(fuzzy(a, b)).toBe(false);
    expect(fuzzy(phrase + " alone is not the whole thought", b)).toBe(false);
  });

  it("unrelated texts", () => {
    const a = "Compound interest rewards the investor who leaves the money alone for decades and never panics.";
    const b = "Lanterns outlast almost every other kind of light because the keepers trim them every single evening without fail, and nobody ever forgets to.";
    expect(fuzzy(a, b)).toBe(false);
  });

  it("a shorter text below the minimum length", () => {
    expect(fuzzy("Trim the wick.", "Rules: trim the wick, check the glass, log the oil, and never leave the lamp room unattended.")).toBe(false);
    expect(fuzzy("Trim the wick before dusk.", "Rules: trim the wick before dusk, check the glass, log the oil, never leave the lamp room.")).toBe(true);
    expect(fuzzy("Trim the wick before dusk.", "Rules: trim the wick before dusk, check the glass, log the oil, never leave the lamp room.", 30)).toBe(false);
  });

  it("texts of nearly the same length are the near-identical case, not containment", () => {
    const a = "Lanterns outlast almost every other kind of light because the keepers trim them every evening.";
    const b = "Lanterns outlast almost every other kind of light because the keepers trim them each evening.";
    expect(fuzzy(a, b)).toBe(false);
  });

  it("the same letters in another order are not a match", () => {
    const shorter = "Harbour lanterns burn slowly through autumn and the keepers learn patience.";
    const longer = shorter + " Another sentence follows here about something else entirely, to make this clearly longer.";
    expect(fuzzy(shorter, longer)).toBe(true); // exact containment
    expect(fuzzy(shorter.split("").reverse().join(""), longer)).toBe(false);
  });
});

describe("containsWithin: same answers as the plain dynamic programme", () => {
  // Reference: best edit distance of `needle` against any stretch of `hay`, no cutoff.
  function best(needle: string, hay: string): number {
    const m = needle.length;
    let prev = Array.from({ length: m + 1 }, (_, i) => i);
    let low = prev[m];
    for (let j = 1; j <= hay.length; j++) {
      const cur = [0];
      for (let i = 1; i <= m; i++) {
        cur[i] = Math.min(prev[i - 1] + (needle[i - 1] === hay[j - 1] ? 0 : 1), prev[i] + 1, cur[i - 1] + 1);
      }
      low = Math.min(low, cur[m]);
      prev = cur;
    }
    return low;
  }

  it("agrees on random small-alphabet strings at every edit limit", () => {
    let seed = 12345;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const word = (n: number) => Array.from({ length: n }, () => "abc"[Math.floor(rand() * 3)]).join("");
    let yes = 0;
    let no = 0;
    for (let n = 0; n < 600; n++) {
      const needle = word(3 + Math.floor(rand() * 25));
      const hay = word(Math.floor(rand() * 60));
      const k = Math.floor(rand() * Math.max(1, needle.length * 0.5));
      const expected = best(needle, hay) <= k;
      expect(containsWithin(needle, hay, k)).toBe(expected);
      if (expected) yes++;
      else no++;
    }
    expect(yes).toBeGreaterThan(100);
    expect(no).toBeGreaterThan(100);
  });
});
