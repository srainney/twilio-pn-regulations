require('dotenv').config();
const https = require('https');
const cheerio = require('cheerio');
const Airtable = require('airtable');
const createCsvWriter = require('csv-writer').createObjectCsvWriter;

// Configuration
const TWILIO_REGULATORY_URL = 'https://www.twilio.com/en-us/guidelines/regulatory';
const CSV_OUTPUT_FILE = 'twilio_regulations.csv';
const GENERATE_CSV = process.env.GENERATE_CSV === 'true';

const AIRTABLE_API_KEY = process.env.AIRTABLE_API_KEY;
const AIRTABLE_BASE_ID = process.env.AIRTABLE_BASE_ID;
const AIRTABLE_TABLE_NAME = process.env.AIRTABLE_TABLE_NAME || 'Regulations';

// Validate Airtable configuration
if (!AIRTABLE_API_KEY || !AIRTABLE_BASE_ID) {
  console.error('Error: Airtable credentials are required.');
  console.error('Please set AIRTABLE_API_KEY and AIRTABLE_BASE_ID in your .env file.');
  console.error('Set GENERATE_CSV=true if you only want to generate a CSV file.');
  if (!GENERATE_CSV) {
    process.exit(1);
  }
}

// Initialize Airtable
const base = AIRTABLE_API_KEY && AIRTABLE_BASE_ID
  ? new Airtable({ apiKey: AIRTABLE_API_KEY }).base(AIRTABLE_BASE_ID)
  : null;

/**
 * Fetch HTML from URL
 */
function fetchHTML(url) {
  return new Promise((resolve, reject) => {
    https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      }
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve(data));
    }).on('error', reject);
  });
}

/**
 * Scrape the Twilio regulatory guidelines page
 */
async function scrapeRegulations() {
  console.log(`Fetching data from ${TWILIO_REGULATORY_URL}...`);

  try {
    const html = await fetchHTML(TWILIO_REGULATORY_URL);
    const $ = cheerio.load(html);
    const countries = [];
    const seen = new Set();

    // Find all card overlay links with aria-label containing country info
    $('a.card-icon__overlay[aria-label]').each((index, element) => {
      const ariaLabel = $(element).attr('aria-label');
      const href = $(element).attr('href');

      if (!ariaLabel || !href || !href.includes('/regulatory')) {
        return;
      }

      // Parse aria-label format: "Country Name (CODE)"
      // Example: "Belize (BZ)"
      const match = ariaLabel.match(/^(.+?)\s*\(([A-Z]{2})\)$/);

      if (!match) {
        return;
      }

      const countryName = match[1].trim();
      const countryCode = match[2].trim();

      // Skip duplicates
      if (seen.has(countryCode)) {
        return;
      }

      // Build full URL if it's a relative path
      const regulationUrl = href.startsWith('http')
        ? href
        : `https://www.twilio.com${href}`;

      countries.push({
        country_name: countryName,
        country_code: countryCode,
        regulation_url: regulationUrl
      });

      seen.add(countryCode);
    });

    // Sort by country name
    countries.sort((a, b) => a.country_name.localeCompare(b.country_name));

    console.log(`Found ${countries.length} countries with regulations`);
    return countries;

  } catch (error) {
    console.error('Error scraping regulations:', error.message);
    throw error;
  }
}

/**
 * Save countries to CSV file
 */
async function saveToCSV(countries) {
  console.log(`Saving data to ${CSV_OUTPUT_FILE}...`);

  const csvWriter = createCsvWriter({
    path: CSV_OUTPUT_FILE,
    header: [
      { id: 'country_name', title: 'country_name' },
      { id: 'country_code', title: 'country_code' },
      { id: 'regulation_url', title: 'regulation_url' }
    ]
  });

  await csvWriter.writeRecords(countries);
  console.log(`Successfully saved ${countries.length} countries to ${CSV_OUTPUT_FILE}`);
}

/**
 * Sync countries with Airtable
 * - Creates new records for countries that don't exist
 * - Updates existing records if data has changed
 * - Deletes records for countries that no longer exist on the website
 */
async function syncWithAirtable(countries) {
  if (!base) {
    console.log('Airtable credentials not configured. Skipping sync.');
    return;
  }

  console.log('\nSyncing with Airtable...');
  console.log(`Table: ${AIRTABLE_TABLE_NAME}`);
  console.log('');

  try {
    // Fetch all existing records from Airtable
    console.log('Fetching existing records from Airtable...');
    const existingRecords = await base(AIRTABLE_TABLE_NAME).select().all();
    console.log(`Found ${existingRecords.length} existing records in Airtable`);
    console.log('');

    const existingByCode = {};
    existingRecords.forEach(record => {
      const code = record.fields.country_code;
      if (code) {
        existingByCode[code] = record;
      }
    });

    // Track which country codes we've scraped from the website
    const scrapedCodes = new Set();

    let createdCount = 0;
    let updatedCount = 0;
    let noChangeCount = 0;

    // Process each country: create or update
    console.log('Processing countries...');
    for (const country of countries) {
      const { country_name, country_code, regulation_url } = country;
      scrapedCodes.add(country_code);

      const recordData = {
        country_name,
        country_code,
        regulation_url
      };

      const existingRecord = existingByCode[country_code];

      if (existingRecord) {
        // Check if update is needed
        const fields = existingRecord.fields;
        const needsUpdate =
          fields.country_name !== country_name ||
          fields.regulation_url !== regulation_url;

        if (needsUpdate) {
          await base(AIRTABLE_TABLE_NAME).update([
            {
              id: existingRecord.id,
              fields: recordData
            }
          ]);
          console.log(`  ✓ Updated: ${country_name} (${country_code})`);
          updatedCount++;
        } else {
          console.log(`  → No change: ${country_name} (${country_code})`);
          noChangeCount++;
        }
      } else {
        // Create new record
        await base(AIRTABLE_TABLE_NAME).create([
          {
            fields: recordData
          }
        ]);
        console.log(`  ✓ Created: ${country_name} (${country_code})`);
        createdCount++;
      }
    }

    // Delete records that no longer exist on the website
    let deletedCount = 0;
    console.log('');
    console.log('Checking for countries to remove...');
    for (const [countryCode, record] of Object.entries(existingByCode)) {
      if (!scrapedCodes.has(countryCode)) {
        await base(AIRTABLE_TABLE_NAME).destroy([record.id]);
        const countryName = record.fields.country_name || 'Unknown';
        console.log(`  ✓ Deleted: ${countryName} (${countryCode})`);
        deletedCount++;
      }
    }

    // Summary
    console.log('');
    console.log('='.repeat(60));
    console.log('Airtable Sync Summary:');
    console.log(`  Created: ${createdCount}`);
    console.log(`  Updated: ${updatedCount}`);
    console.log(`  Deleted: ${deletedCount}`);
    console.log(`  No change: ${noChangeCount}`);
    console.log(`  Total in Airtable: ${countries.length}`);
    console.log('='.repeat(60));
  } catch (error) {
    console.error('Error syncing with Airtable:', error.message);
    throw error;
  }
}

/**
 * Main function
 */
async function main() {
  try {
    console.log('='.repeat(60));
    console.log('Twilio Phone Number Regulations Scraper');
    console.log('='.repeat(60));
    console.log('');

    // Scrape the data from Twilio's website
    const countries = await scrapeRegulations();

    if (countries.length === 0) {
      console.log('No countries found. Please check the scraper logic.');
      process.exit(1);
    }

    // Save to CSV if enabled
    if (GENERATE_CSV) {
      await saveToCSV(countries);
    }

    // Sync with Airtable (main function)
    await syncWithAirtable(countries);

    console.log('');
    console.log('='.repeat(60));
    console.log('✓ Scraping and sync completed successfully!');
    console.log('='.repeat(60));

  } catch (error) {
    console.error('Fatal error:', error);
    process.exit(1);
  }
}

// Run the scraper
main();
