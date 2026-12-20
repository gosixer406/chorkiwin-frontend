import test from 'node:test'
import assert from 'node:assert/strict'
import { isMaintenanceResponse } from './maintenance.js'

test('only a 503 that says maintenance counts', () => {
    assert.equal(isMaintenanceResponse(503, { success: false, maintenance: true, message: 'x' }), true)
    assert.equal(isMaintenanceResponse(503, { success: false, message: 'Service Unavailable' }), false)
    assert.equal(isMaintenanceResponse(500, { maintenance: true }), false)
    assert.equal(isMaintenanceResponse(503, null), false)
})
