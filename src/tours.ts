// Three short guided tours. Each step sets the map up and says one thing about it.
import type { HeightKey, LensKey } from './physics.ts';
import type { Group } from './zoo.ts';

export interface Step {
  say: string;
  /** a plasma to fly to; without one, the whole map */
  id?: string;
  lens?: LensKey;
  height?: HeightKey;
  show?: Group;
  /** frequency of a wave to shine through everything, Hz */
  f?: number;
  path?: string;
}
export interface Tour {
  id: string;
  name: string;
  steps: Step[];
}

export const TOURS: Tour[] = [
  {
    id: 'plasma',
    name: 'What makes a plasma?',
    steps: [
      { say: 'A plasma is gas with free electrons and ions. Every one here sits at its own density, from left to right, and electron temperature, from front to back.' },
      { say: 'Put a charge into a plasma and others crowd round to hide it. The distance that takes is the Debye length. The lines on the floor join places where it is the same.', lens: 'debye' },
      { id: 'flame', say: 'A candle flame is only a few hundred Debye lengths wide, and its electrons hit gas before they can swing back and forth. It is barely a plasma.' },
      { id: 'neon', say: 'A neon sign has similar numbers of electrons, but far less gas in the way. They reach 35,000 K while the tube stays cool.' },
      { id: 'nebula', say: 'The Orion Nebula is emptier than most vacuum chambers. It is still an excellent plasma, because it is about 10¹⁸ Debye lengths wide. Size makes up for density.' },
      { say: 'The other test is how many electrons share the hiding. In the hatched corner there is less than one per Debye sphere, and the usual picture fails.', lens: 'number' },
      { id: 'jupiter', say: 'Inside Jupiter is such a place. Pressure frees the electrons and quantum rules set how they move. It is matter in between plasma and liquid metal.', lens: 'number' },
    ],
  },
  {
    id: 'radio',
    name: 'Why radio goes silent',
    steps: [
      { say: 'Electrons in a plasma can swing back and forth only so fast: the plasma frequency. The lines on the floor now show it. A slower wave is pushed back out.', lens: 'frequency' },
      { say: 'This is AM radio, at 1 MHz. The blue wall is the cutoff: thick plasmas to its right are too dense to let it through.', lens: 'frequency', f: 1e6 },
      { id: 'ionosphere', say: 'The ionosphere is on the far side of that wall, so AM radio bounces off it. That is how distant stations are heard, best of all at night.', f: 1e6 },
      { id: 'ionosphere', say: 'FM radio, at 100 MHz, is fast enough to go straight through. It does not come back down, so FM only reaches the horizon.', f: 1e8 },
      { id: 'reentry', say: 'A returning spacecraft makes its own plasma, a million times denser. At 2.4 GHz almost nothing gets out, and the crew are out of contact.', f: 2.4e9 },
      { id: 'reentry', say: 'A faster signal, at 30 GHz, does get through this one. Denser re-entries need other tricks, such as sending the signal up to a satellite from behind.', f: 3e10 },
      { id: 'neon', say: 'Density is not everything. A neon tube is so thin that much of a slow radio wave leaks through, even though its electrons are dense enough to stop it.', f: 1e6 },
      { say: 'Green light passes through nearly everything here. Only matter as dense as a star’s centre, a planet’s or a fusion capsule’s turns it away.', lens: 'frequency', f: 5.635e14 },
    ],
  },
  {
    id: 'fusion',
    name: 'Three ways to fusion',
    steps: [
      { say: 'Fusion needs fuel that is hot, dense and held together for long enough. These three share the work out very differently.', show: 'fusion' },
      { id: 'sun-core', say: 'The Sun uses gravity. Its centre is cooler than any reactor and fuses very slowly, but it is huge and has billions of years.' },
      { id: 'tokamak', say: 'A tokamak uses magnetic fields. The fuel is 200,000 times thinner than air, so it must be many times hotter than the Sun’s centre and stay in place for seconds.' },
      { id: 'icf', say: 'Laser fusion holds nothing. It squeezes a capsule so hard that the fuel burns in a tenth of a nanosecond, before it can fly apart.' },
      { say: 'Height is now the pressure of the electrons. The tokamak works at a few atmospheres. The other two need a hundred billion.', show: 'fusion', height: 'pressure' },
      { say: 'Inside a tokamak the plasma must also cool from 23,000 to about 2 electronvolts on its way to the wall. That journey is one of the hardest parts.', path: 'tokamak' },
    ],
  },
];
export const tourById = new Map(TOURS.map((t) => [t.id, t]));
