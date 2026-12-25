import { db } from './db';

/**
 * A change to the calendar is made whole or not at all (26 Dec 2026).
 *
 * Accepting a change to a plan took the old session off the calendar in one write and put the new one on in another, and
 * kept the plan in a third. The app closed between two of them left the day empty, or a plan that did not know its own
 * sessions, and what was left travelled to the rider's other devices as the rider's wish. Every change that replaces
 * sessions is now one transaction: the browser keeps all of it or none, whatever happens to the app, and a round with
 * the other devices reads the calendar before the change or after it, never between (devicesync, localDoc).
 *
 * Nothing in here may wait for anything but the database: a transaction ends the moment it does. What has to be read or
 * worked out first is, and the screens are told afterwards. The `async` around the work is needed: Dexie keeps a
 * transaction open across an await only in a function that says it is one.
 */
export const inOneStep = <T>(work: () => Promise<T>): Promise<T> => db.transaction('rw', [db.planned, db.workouts, db.plans, db.settings, db.tombstones], async () => work());
