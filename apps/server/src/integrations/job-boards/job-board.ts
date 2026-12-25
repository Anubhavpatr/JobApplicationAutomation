export interface BoardJob {
  externalId: string; title: string; location: string; remote: boolean;
  url: string; formUrl: string; description: string; publishedAt: string | null;
}
export interface BoardListing { company?: string; jobs: BoardJob[] }

export interface JobBoard {
  /** Returns the company's id on this board if the address belongs to it. */
  recognise(url: URL): string | null;
  /** Which job an address on this board shows, whether it is the advert, the form or the confirmation. */
  recogniseJob(url: URL): { companyId: string; jobId: string } | null;
  list(companyId: string): Promise<BoardListing>;
}
