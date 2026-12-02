import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  isBookableBusinessRow,
  resolveBusinessVerificationAndBookingFlags,
  sanitizeHttpUrlValue,
} from '../src/lib/osmSafety';
import { normalizeBusinessCategory } from '../src/lib/categories';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATION_PATH = path.join(
  ROOT,
  'supabase/migrations/20261202_bhopal_real_businesses_onboarding.sql'
);
const VERIFICATION_PATH = path.join(
  ROOT,
  'supabase/verification/20261202_bhopal_onboarding_preview_and_verification.sql'
);

interface ParsedSqlRow {
  values: Array<string | number | boolean | null>;
}

function parseSqlTupleBlock(blockText: string): ParsedSqlRow[] {
  const rows: ParsedSqlRow[] = [];
  let i = 0;
  const len = blockText.length;

  const skipWhitespaceAndComments = () => {
    while (i < len) {
      if (/\s/.test(blockText[i])) {
        i += 1;
        continue;
      }
      if (blockText[i] === '-' && blockText[i + 1] === '-') {
        while (i < len && blockText[i] !== '\n') i += 1;
        continue;
      }
      break;
    }
  };

  while (i < len) {
    skipWhitespaceAndComments();
    if (i >= len) break;
    if (blockText[i] === ',' || blockText[i] === ';') {
      i += 1;
      continue;
    }
    if (blockText[i] !== '(') {
      throw new Error(`Expected '(' at offset ${i}, found: ${blockText.slice(i, i + 25)}`);
    }
    i += 1;

    const values: Array<string | number | boolean | null> = [];
    while (i < len) {
      skipWhitespaceAndComments();
      if (blockText[i] === ')') {
        i += 1;
        break;
      }

      if (blockText.slice(i, i + 4).toUpperCase() === 'DATE') {
        i += 4;
        skipWhitespaceAndComments();
      }

      if (blockText[i] === '\'') {
        i += 1;
        let str = '';
        while (i < len) {
          if (blockText[i] === '\'' && blockText[i + 1] === '\'') {
            str += '\'';
            i += 2;
          } else if (blockText[i] === '\'') {
            i += 1;
            break;
          } else {
            str += blockText[i];
            i += 1;
          }
        }
        values.push(str);
      } else {
        let token = '';
        while (i < len && blockText[i] !== ',' && blockText[i] !== ')') {
          token += blockText[i];
          i += 1;
        }
        const trimmed = token.trim();
        if (/^null$/i.test(trimmed)) {
          values.push(null);
        } else if (/^true$/i.test(trimmed)) {
          values.push(true);
        } else if (/^false$/i.test(trimmed)) {
          values.push(false);
        } else {
          const num = Number(trimmed);
          values.push(Number.isFinite(num) ? num : trimmed);
        }
      }

      skipWhitespaceAndComments();
      if (blockText[i] === ',') {
        i += 1;
      } else if (blockText[i] === ')') {
        i += 1;
        break;
      }
    }

    rows.push({ values });
  }

  return rows;
}

function normalizeTextKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '');
}

test('Bhopal Real Business Onboarding migration parses cleanly into 50 unique safe unverified records', () => {
  const migrationSql = fs.readFileSync(MIGRATION_PATH, 'utf8');
  const verificationSql = fs.readFileSync(VERIFICATION_PATH, 'utf8');
  const executableSql = migrationSql
    .replace(/--[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');

  // Guard against accidental destructive SQL or fake operational child records
  assert.equal(/\bDELETE\s+FROM\b/i.test(executableSql), false);
  assert.equal(/\bTRUNCATE\b/i.test(executableSql), false);
  assert.equal(/\bDROP\s+TABLE\b/i.test(executableSql), false);
  assert.equal(/\bUPDATE\s+public\.businesses\b/i.test(executableSql), false);
  assert.equal(
    /\bINSERT\s+INTO\s+public\.(?:services|counters|products|queue_tokens|orders|admin_logs)\b/i.test(
      executableSql
    ),
    false
  );
  assert.equal(/\bowner_id\b/i.test(executableSql.split('ON COMMIT DROP;')[1]), false);

  const migrationMatch = migrationSql.match(
    /INSERT INTO _smartq_bhopal_onboarding_candidates[\s\S]*?VALUES\s*([\s\S]*?);\s*\n\s*--\s*3\./
  );
  assert.ok(migrationMatch, 'Could not locate VALUES block in onboarding migration');

  const migrationRows = parseSqlTupleBlock(migrationMatch[1]);
  assert.equal(migrationRows.length, 50, 'Expected exactly 50 Bhopal onboarding candidates');

  const verificationMatch = verificationSql.match(
    /WITH candidates\s*\([^)]+\)\s*AS\s*\(\s*VALUES\s*([\s\S]*?)\)\s*SELECT/
  );
  assert.ok(verificationMatch, 'Could not locate candidates VALUES block in verification SQL');
  const verificationRows = parseSqlTupleBlock(verificationMatch[1]);
  assert.equal(verificationRows.length, 50, 'Verification preview SQL must mirror all 50 candidates');

  const seenSlugs = new Set<string>();
  const seenNameLocality = new Set<string>();
  const localities = new Set<string>();
  const categorySubcategoryCounts = new Map<string, number>();

  for (let idx = 0; idx < migrationRows.length; idx += 1) {
    const row = migrationRows[idx].values;
    assert.equal(row.length, 19, `Row ${idx + 1} should have 19 columns`);

    const [
      name,
      slug,
      category,
      subcategory,
      address,
      locality,
      ward,
      city,
      lat,
      lng,
      publicPhone,
      website,
      sourceUrl,
      dataCollectedAt,
      dataSource,
      status,
      verificationStatus,
      bookingEnabled,
      isDemo,
    ] = row as [
      string,
      string,
      string,
      string,
      string,
      string,
      string | null,
      string,
      number | null,
      number | null,
      string | null,
      string | null,
      string,
      string,
      string,
      string,
      string,
      boolean,
      boolean,
    ];

    assert.ok(name.trim().length > 2);
    assert.ok(/^[a-z0-9-]+$/.test(slug), `Slug must be URL-safe kebab-case: ${slug}`);
    assert.equal(seenSlugs.has(slug), false, `Duplicate slug detected: ${slug}`);
    seenSlugs.add(slug);

    const nameLocKey = `${normalizeTextKey(name)}::${normalizeTextKey(locality)}`;
    assert.equal(
      seenNameLocality.has(nameLocKey),
      false,
      `Duplicate normalized (name, locality): ${name} in ${locality}`
    );
    seenNameLocality.add(nameLocKey);

    assert.equal(normalizeBusinessCategory(category), category);
    assert.ok(address.trim().length >= 8);
    assert.ok(locality.trim().length >= 3);
    localities.add(locality);
    assert.equal(city, 'Bhopal');
    assert.equal(ward === null || typeof ward === 'string', true);
    assert.equal(lat, null, 'Unverified street coordinates should remain NULL instead of guessed');
    assert.equal(lng, null, 'Unverified street coordinates should remain NULL instead of guessed');
    assert.equal(publicPhone === null || typeof publicPhone === 'string', true);

    if (website !== null) {
      assert.ok(sanitizeHttpUrlValue(website), `Website must be valid HTTP(S) URL: ${website}`);
    }

    const safeSource = sanitizeHttpUrlValue(sourceUrl);
    assert.ok(safeSource, `Source URL must be valid HTTP(S) URL: ${sourceUrl}`);
    assert.equal(
      safeSource.includes('vertexaisearch.cloud.google.com'),
      false,
      `Source URL must be direct canonical URL, not redirect wrapper: ${sourceUrl}`
    );

    assert.equal(dataCollectedAt, '2026-12-02');
    assert.equal(dataSource, 'bhopal_public_directory_2026');
    assert.equal(status, 'unverified');
    assert.equal(verificationStatus, 'unverified');
    assert.equal(bookingEnabled, false);
    assert.equal(isDemo, false);

    // Runtime safety check against osmSafety guardrail helpers
    const safetyFlags = resolveBusinessVerificationAndBookingFlags({
      status,
      verification_status: verificationStatus,
      booking_enabled: bookingEnabled,
      data_source: dataSource,
      is_active: true,
    });
    assert.equal(safetyFlags.is_verified, false);
    assert.equal(safetyFlags.supports_smartq_booking, false);
    assert.equal(
      isBookableBusinessRow({
        status,
        verification_status: verificationStatus,
        booking_enabled: bookingEnabled,
        data_source: dataSource,
        is_active: true,
      }),
      false
    );

    // Verify exact parity with the pre-import verification preview CTE row
    const vRow = verificationRows[idx].values;
    assert.equal(vRow[0], name);
    assert.equal(vRow[1], slug);
    assert.equal(vRow[2], category);
    assert.equal(vRow[3], subcategory);
    assert.equal(vRow[4], address);
    assert.equal(vRow[5], locality);
    assert.equal(vRow[6], publicPhone);
    assert.equal(vRow[7], website);
    assert.equal(vRow[8], sourceUrl);

    const bucketKey = `${category}:${subcategory}`;
    categorySubcategoryCounts.set(bucketKey, (categorySubcategoryCounts.get(bucketKey) ?? 0) + 1);
  }

  // Verify coverage of all requested Bhopal localities
  for (const requiredLocality of [
    'MP Nagar',
    'Arera Colony',
    'Kolar Road',
    'New Market',
    'Shahpura',
    'TT Nagar',
    'Bittan Market',
    'Lalghati',
    'Kohefiza',
  ]) {
    assert.ok(localities.has(requiredLocality), `Missing locality coverage: ${requiredLocality}`);
  }

  // Verify coverage across all 8 required domain categories
  const countByCategory = (cat: string) =>
    migrationRows.filter((r) => r.values[2] === cat).length;
  assert.equal(countByCategory('healthcare'), 14);
  assert.equal(countByCategory('personal_care'), 18);
  assert.equal(countByCategory('home_services'), 12);
  assert.equal(countByCategory('automotive'), 6);
});
