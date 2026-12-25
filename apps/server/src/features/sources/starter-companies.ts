import type { JobBoardId } from "@jobpilot/contracts";

/**
 * Companies whose boards listed jobs in Australia, India or both on 2026-12-25. This is only a start: the user adds
 * any others in the dashboard. Each entry is the company's id on the board, then its name.
 */
const COMPANIES: Record<JobBoardId, string> = {
  greenhouse: `airbnb=Airbnb, akunacapital=Akuna Capital, adyen=Adyen, anthropic=Anthropic, asana=Asana, binance=Binance, block=Block, braze=Braze,
    buildkite=Buildkite, coinbase=Coinbase, cultureamp=Culture Amp, databricks=Databricks, datadog=Datadog, deliveroo=Deliveroo, dropbox=Dropbox, druva=Druva,
    elastic=Elastic, eucalyptus=Eucalyptus, figma=Figma, fivetran=Fivetran, flexport=Flexport, gitlab=GitLab, glance=Glance, groww=Groww, hellofresh=HelloFresh,
    highradius=HighRadius, imc=IMC, inmobi=InMobi, intercom=Intercom, jumptrading=Jump Trading, mongodb=MongoDB, nearmap=Nearmap, octopusdeploy=Octopus Deploy,
    okta=Okta, pinterest=Pinterest, prospa=Prospa, quantium=Quantium, reddit=Reddit, ripple=Ripple, roblox=Roblox, rubrik=Rubrik, samsara=Samsara, sigmoid=Sigmoid,
    stripe=Stripe, toast=Toast, turing=Turing, twilio=Twilio, vercel=Vercel, verkada=Verkada, vivcourt=Vivcourt, zscaler=Zscaler`,
  lever: "cred=CRED, deputy=Deputy, floqast=FloQast, kogan=Kogan, mable=Mable, meesho=Meesho, nium=Nium, outreach=Outreach, palantir=Palantir, paytm=Paytm, veeva=Veeva",
  ashby: `airwallex=Airwallex, amplitude=Amplitude, decagon=Decagon, elevenlabs=ElevenLabs, halter=Halter, harvey=Harvey, langchain=LangChain, linear=Linear, lorikeet=Lorikeet,
    notion=Notion, openai=OpenAI, relevanceai=Relevance AI, render=Render, sierra=Sierra, siteminder=SiteMinder, snowflake=Snowflake, thoughtworks=Thoughtworks,
    tracksuit=Tracksuit, vanta=Vanta, wayflyer=Wayflyer, xero=Xero`,
};

export const STARTER_COMPANIES = (Object.entries(COMPANIES) as [JobBoardId, string][]).flatMap(([board, list]) =>
  list.split(",").map((entry) => {
    const [companyId, company] = entry.trim().split("=");
    return { board, companyId, company };
  }));
