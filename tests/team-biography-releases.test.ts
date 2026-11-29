import { describe, expect, it, vi } from "vitest";
import { loadReleasedTeamBios, type TeamBioDocument } from "../src/data/team-biography-releases";
import { getTeamRoster } from "../src/data/team-profiles";

const row = { _id: "team-bio-naomi", _rev: "test-rev", isActive: true, bio: "English bio.", bioFr: "Présentation en français." };
const release = { naomi: row._rev };
const roster = (locale: "en" | "fr") => getTeamRoster(locale).groups.flatMap(group => group.profiles);

describe("released bilingual team bios", () => {
  it("renders the unchanged local roster without querying unapproved production content", async () => {
    const fetch = vi.fn();
    expect(await loadReleasedTeamBios({}, fetch)).toEqual({});
    expect(fetch).not.toHaveBeenCalled();
  });

  it("returns only the released bio pair; identity, order, group and portraits remain local", async () => {
    const fetch = vi.fn(async () => [
      { ...row, role: "unapproved role", photo: { asset: { _ref: "unapproved" } } },
      { ...row, _id: "team-bio-ashley-b" },
    ]);
    const bios = await loadReleasedTeamBios(release, fetch);
    expect(fetch).toHaveBeenCalledWith([row._id]);
    expect(bios).toEqual({ naomi: { en: row.bio, fr: row.bioFr } });
    for (const lang of ["en", "fr"] as const) {
      const after = getTeamRoster(lang, bios).groups.flatMap(group => group.profiles);
      expect(after).toEqual(roster(lang).map(person => person.id === "naomi" ? { ...person, bio: bios.naomi![lang] } : person));
      expect(after).toHaveLength(9);
    }
  });

  it.each([
    { ...row, _rev: "new-edit" }, { ...row, _id: "team-1" }, { ...row, _id: "team-sample-1" },
    { ...row, _id: "drafts." + row._id }, { ...row, _id: "versions.future." + row._id },
    { ...row, isActive: false }, { ...row, bioFr: " " }, { ...row, bio: null },
  ])("falls back on ineligible, changed, seed, draft, inactive or untranslated content %#", async (doc) => {
    expect(await loadReleasedTeamBios(release, async () => [doc])).toEqual({});
  });

  it("can still render the reviewed roster if Sanity is unavailable", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(await loadReleasedTeamBios(release, async (): Promise<TeamBioDocument[]> => { throw Error("offline"); })).toEqual({});
      expect(log).toHaveBeenCalled();
    } finally { log.mockRestore(); }
  });
});
