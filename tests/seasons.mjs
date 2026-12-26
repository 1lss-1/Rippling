// Node 22.18+ with full ICU. Run node tests/seasons.mjs
import assert from 'node:assert/strict'
import {chinaDay,forDay} from '../src/frontend/src/utils/seasons.ts'
function name(date){return forDay(chinaDay(Date.parse(date)))?.name}
for(const [date,event] of Object.entries({
  '2026-02-16':'除夕','2026-02-17':'春节','2026-03-03':'元宵节',
  '2026-06-19':'端午节','2026-09-25':'中秋节','2027-02-06':'春节',
  '2026-05-10':'母亲节','2026-06-21':'父亲节','2026-11-26':'感恩节',
  '2026-04-05':'复活节','2027-03-28':'复活节','2020-10-01':'中秋节',
  '2026-12-24T15:59:59Z':'平安夜','2026-12-24T16:00:00Z':'圣诞节',
  '2026-12-25T16:00:00Z':undefined,'2014-10-01':'国庆节','2014-11-01':undefined,
  '2026-12-31T16:00:00Z':'元旦'
}))assert.equal(name(date),event,date)
console.log('Calendar passed')
