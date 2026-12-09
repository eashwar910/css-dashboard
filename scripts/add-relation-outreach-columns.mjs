#!/usr/bin/env node
// One-off (2026-12-09), safe to re-run: add `Company Type` and `Contacted By`
// (both text) to External Relations. Contacted By holds a committee member's name.
//
// Usage: node --env-file=.env.local scripts/add-relation-outreach-columns.mjs

import { Client } from '@notionhq/client'

const { NOTION_TOKEN, NOTION_EXTERNAL_RELATIONS_DS_ID: ds } = process.env
if (!NOTION_TOKEN || !ds) {
  console.error('NOTION_TOKEN and NOTION_EXTERNAL_RELATIONS_DS_ID must be set')
  process.exit(1)
}
const notion = new Client({ auth: NOTION_TOKEN, notionVersion: '2026-03-11' })

const { properties } = await notion.dataSources.retrieve({ data_source_id: ds })
const missing = ['Company Type', 'Contacted By'].filter((name) => !properties[name])
if (missing.length === 0) console.log('External Relations already has both columns')
else {
  await notion.dataSources.update({ data_source_id: ds, properties: Object.fromEntries(missing.map((n) => [n, { rich_text: {} }])) })
  console.log(`External Relations: added ${missing.join(', ')}`)
}
