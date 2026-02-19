# Twilio Phone Number Regulations Scraper

A web scraper that extracts country names and regulatory links from [Twilio's regulatory guidelines page](https://www.twilio.com/en-us/guidelines/regulatory) and automatically syncs the data with Airtable.

## Features

- Scrapes country names, codes, and regulation URLs from Twilio's regulatory page
- Automatically syncs with Airtable:
  - **Creates** new country records when they appear on the website
  - **Updates** existing records when data changes
  - **Deletes** records for countries no longer listed on the website
- Built with Node.js using native https and cheerio (no headless browser needed)
- Lightweight and fast - perfect for scheduled runs on Heroku

## Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Airtable (Required)

1. Create an Airtable base and table
2. Add these fields to your Airtable table:
   - `country_name` (Single line text)
   - `country_code` (Single line text)
   - `regulation_url` (URL)
3. Get your Airtable API key from https://airtable.com/create/tokens
4. Copy `.env.example` to `.env` and fill in your credentials:

```bash
cp .env.example .env
```

Edit `.env` with your values:
```
AIRTABLE_API_KEY=your_api_key_here
AIRTABLE_BASE_ID=your_base_id_here
AIRTABLE_TABLE_NAME=Regulations
```

**Note:** The Base ID can be found in your Airtable base URL (e.g., `https://airtable.com/appXXXXXXXXXX`)

## Usage

### Run the Scraper

Once you've configured your `.env` file, run:

```bash
npm start
```

The scraper will:
1. Fetch all countries from Twilio's regulatory page
2. Sync with your Airtable base:
   - Create new records for new countries
   - Update existing records if URLs or names change
   - Delete records for countries removed from the website
3. Display a summary of changes

### Optional: Generate CSV

If you want to generate a CSV file (e.g., for the initial setup), set `GENERATE_CSV=true` in your `.env` file:

```bash
echo "GENERATE_CSV=true" >> .env
npm start
```

This creates `twilio_regulations.csv` with all countries and their regulation links.

## Airtable Table Structure

Create a table with these fields:

| Field Name | Field Type | Description |
|------------|------------|-------------|
| country_name | Single line text | Full country name |
| country_code | Single line text | Two-letter ISO country code |
| regulation_url | URL | Link to Twilio's regulatory page for that country |

## Deployment to Heroku

### Prerequisites

- Heroku account and CLI installed
- Git repository initialized

### Steps

1. Initialize git repository (if not already done):
```bash
git init
git add .
git commit -m "Initial commit"
```

2. Set up Heroku app:
```bash
heroku create your-app-name
heroku config:set AIRTABLE_API_KEY=your_api_key
heroku config:set AIRTABLE_BASE_ID=your_base_id
heroku config:set AIRTABLE_TABLE_NAME=Regulations
```

3. Deploy:
```bash
git push heroku main
```

4. Set up Heroku Scheduler for periodic runs:
```bash
heroku addons:create scheduler:standard
heroku addons:open scheduler
```

Add a job to run `npm start` at your desired frequency (daily, weekly, etc.).

## Output Format

The CSV file contains three columns:

```csv
country_name,country_code,regulation_url
Algeria,DZ,https://www.twilio.com/en-us/guidelines/dz/regulatory
Argentina,AR,https://www.twilio.com/en-us/guidelines/ar/regulatory
Australia,AU,https://www.twilio.com/en-us/guidelines/au/regulatory
...
```

## License

MIT
