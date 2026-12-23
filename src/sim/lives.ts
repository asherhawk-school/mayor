import { BALANCE } from '../config/balance.ts';
import { addPerson, assignHome, loseWork, removePerson } from './population.ts';
import { Built } from './tiles.ts';
import type { World } from './world.ts';

const { residents, time } = BALANCE;

/** Birthdays, babies, moving out of the family home, and death. Runs once a day for each person. */
export function live(w: World, r: number): void {
  const { people, households, dice, places } = w;
  const h = people.household[r];
  if (people.birthday[r] === w.day % time.daysPerYear && people.movedIn[r] !== w.day) {
    people.age[r]++;
    // School is over.
    if (people.age[r] === residents.adultAge) {
      // Good schools make for better-paid adults.
      const lesson = people.work[r] === -1 ? -0.5 : w.state.money.funding.schools - 1;
      people.skill[r] = Math.min(1.6, Math.max(0.6, people.skill[r] + lesson * residents.schoolSkill));
      loseWork(w, r);
    }
    if (people.age[r] > 70 && dice.chance((people.age[r] - 70) * 0.012)) return removePerson(w, r);
  }
  const age = people.age[r];
  // The first adult listed in a couple decides for both, so a family has at most one baby at a time.
  if (age >= 22 && age <= 42 && households.home[h] !== -1 && households.member(h, 0) === r && households.size[h] >= 2 && households.size[h] < 5) {
    if (people.isWorkingAge(households.member(h, 1)) && dice.chance(0.11 / time.daysPerYear)) addPerson(w, h, 0, people.lastName[r]);
  }
  if (age >= 20 && age < 40 && households.size[h] > 1 && people.work[r] !== -1 && isGrownChild(w, r) && dice.chance(0.04)) {
    const home = places.of(Built.Homes).find((tile) => places.openHomes(tile) > 0);
    if (home !== undefined) startHousehold(w, r, home);
  }
}

function isGrownChild(w: World, r: number): boolean {
  const { people, households } = w;
  const h = people.household[r];
  for (let i = 0; i < households.size[h]; i++) if (people.age[households.member(h, i)] >= people.age[r] + 17) return true;
  return false;
}

/** Someone moves out into a home of their own. */
function startHousehold(w: World, r: number, home: number): void {
  const { people, households } = w;
  const h = households.add(-1);
  if (h === -1) return;
  const old = people.household[r];
  const share = households.savings[old] / households.size[old];
  households.leave(old, r);
  households.savings[old] -= share;
  households.join(h, r);
  households.savings[h] = share;
  people.household[r] = h;
  assignHome(w, h, home);
}
