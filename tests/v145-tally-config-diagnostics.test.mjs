import test from 'node:test';
import assert from 'node:assert/strict';
import {tallyConfigReason} from '../netlify/functions/sample-tally.mjs';
test('configuration diagnostics report predefined stages and reasons without secret values',()=>{
 assert.deepEqual(tallyConfigReason('tally-database-config',new Error('Server secret key required')),{stage:'tally-database-config',reason:'missing-or-invalid-server-secret'});
 assert.deepEqual(tallyConfigReason('workspace-read',new Error('Workspace unavailable or not initialized')),{stage:'workspace-read',reason:'workspace-not-initialized'});
 assert.deepEqual(tallyConfigReason('blob-store-connect',new Error('private-token synthetic secret')),{stage:'blob-store-connect',reason:'unspecified'});
 assert.deepEqual(tallyConfigReason('workspace-read',new Error('constructor')),{stage:'workspace-read',reason:'unspecified'});
});
