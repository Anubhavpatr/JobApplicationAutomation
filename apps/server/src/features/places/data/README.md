# Place data

Countries, regions and cities with at least 15,000 people, from [GeoNames](https://www.geonames.org/) (CC BY 4.0),
downloaded 2026-12-25 from `countryInfo.txt`, `admin1CodesASCII.txt` and `cities15000.zip`. Suburbs and abandoned
places are left out, and so are airport codes, since some are ordinary words ("THE"). Address abbreviations for Australian, Canadian and Indian regions were added by hand.

- `countries.tsv`: code, three-letter code, name
- `regions.tsv`: key, name, plain name, abbreviation
- `cities.tsv`: id, name, plain name, country, region, population, other names (for cities of 100,000 or more)
