#!/usr/bin/env node
// Daily format failures and opt-in review timeouts. Use --dry-run to preview.
import { parseArgs } from 'node:util';
import { createGitHub } from './lib/github.mjs';
import { closeStale } from './lib/stale.mjs';

const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean', default: false } } });
await closeStale(createGitHub(), { dryRun: values['dry-run'] });
