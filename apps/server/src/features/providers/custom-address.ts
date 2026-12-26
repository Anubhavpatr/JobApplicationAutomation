import { lookup } from "node:dns";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Agent, fetch as fetchWith } from "undici";
import { UserFacingError } from "../../errors/user-facing-error.ts";

/** Addresses that are not on the public internet: this computer, its network, and what cloud providers keep for themselves. */
// One list for each kind, because Node also compares IPv4 addresses with the IPv6 range that holds all of them.
const internal = { 4: new BlockList(), 6: new BlockList() };
for (const [network, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) internal[4].addSubnet(network, bits, "ipv4");
// The ranges after the first four hold an IPv4 address inside, which could be an internal one.
for (const [network, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["::ffff:0:0", 96], ["64:ff9b::", 96], ["2002::", 16]] as const) internal[6].addSubnet(network, bits, "ipv6");

export const isInternal = (address: string) => {
  const version = isIP(address);
  return version === 6 ? internal[6].check(address, "ipv6") : version === 4 ? internal[4].check(address) : true;
};

const refused = () => new UserFacingError("This address is inside the server's own network. An admin can allow such addresses under System.", 400);

/** Refuses an address that names an internal one directly. A name is checked again at each connection, when it is known where it leads. */
export function checkAddress(address: string) {
  const host = new URL(address).hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) ? isInternal(host) : /(?:^|\.)(?:localhost|local|internal)$/i.test(host)) throw refused();
}

const publicOnly: LookupFunction = (host, options, done) => lookup(host, { ...options, all: true }, (error, found) => {
  if (error) return done(error, "", 0);
  if (!found.length || found.some(({ address }) => isInternal(address))) return done(refused(), "", 0);
  if (options.all) done(null, found);
  else done(null, found[0].address, found[0].family);
});
const outside = new Agent({ connect: { lookup: publicOnly } });

/** Sends a request to an address a user entered (SEC-6). Follows no redirects, because they could lead inside after all. */
export const fetchOutside: typeof fetch = async (url, init) => {
  checkAddress(String(url));
  return await fetchWith(String(url), { ...init, redirect: "manual", dispatcher: outside } as Parameters<typeof fetchWith>[1]) as unknown as Response;
};
/** The same without the check of where it leads, for when an admin allows local addresses. */
export const fetchAnywhere: typeof fetch = (url, init) => fetch(url, { ...init, redirect: "manual" });
