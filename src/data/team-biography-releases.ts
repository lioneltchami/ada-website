// Never populate this from a CMS query. For an approved *bilingual* bio, use
// a Sanity teamMember ID of "team-bio-" + the existing roster key, then pin
// its reviewed, published _rev below. Editing the doc invalidates the release.
// Photos require separate consent in team-profiles.ts and are not queried.
import type { PersonId } from "./team-profiles";

export type TeamBioReleases = Partial<Record<PersonId, string>>;
export const teamBioReleases: Readonly<TeamBioReleases> = {};

export interface TeamBioDocument {
  _id: string;
  _rev: string;
  isActive: boolean;
  bio?: string | null;
  bioFr?: string | null;
}

export type TeamBios = Partial<Record<PersonId, { en: string; fr: string }>>;

export async function loadReleasedTeamBios(
  releases: Readonly<TeamBioReleases>,
  fetchDocs: (ids: string[]) => Promise<TeamBioDocument[]>,
): Promise<TeamBios> {
  const keys = (Object.keys(releases) as PersonId[]).filter(key => releases[key]);
  if (!keys.length) return {};

  const idFor = (key: PersonId) => "team-bio-" + key;
  const bios: TeamBios = {};
  try {
    const rows = await fetchDocs(keys.map(idFor));
    for (const key of keys) {
      const row = rows.find(row => row._id === idFor(key) && row._rev === releases[key] && row.isActive === true);
      const en = typeof row?.bio === "string" && row.bio.trim();
      const fr = typeof row?.bioFr === "string" && row.bioFr.trim();
      if (en && fr) bios[key] = { en, fr };
    }
  } catch {
    console.warn("Team biographies unavailable; using the reviewed local roster.");
  }
  return bios;
}
