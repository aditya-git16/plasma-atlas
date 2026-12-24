// Three short guided tours. Each step sets the map up, shows one drawing (src/diagrams.ts) and says one thing.
import type { HeightKey, LensKey } from './physics.ts';
import type { Group } from './zoo.ts';

export interface Step {
  title: string;
  say: string;
  /** the drawing, by its name in DIAGRAMS */
  art: string;
  /** a plasma to fly to; without one, the whole map */
  id?: string;
  /** plasmas that stand out when the whole map is shown */
  look?: string[];
  lens?: LensKey;
  height?: HeightKey;
  show?: Group;
  /** frequency of a wave to shine through everything, Hz */
  f?: number;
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
      { title: 'A gas that has come apart', art: 'ionise', say: 'Heat a gas enough and electrons break free from their atoms. What is left behind are ions. Now everything carries a charge, so everything pushes and pulls on everything else. All 21 plasmas on the map are like this.' },
      { title: 'It hides charges', art: 'shield', lens: 'debye', look: [], say: 'Put a charge into a plasma, and electrons crowd round until it can no longer be felt from outside. The distance this takes is the Debye length. Each line on the floor of the map joins places where it is the same.' },
      { title: 'Test 1: is it wide enough?', art: 'size', id: 'nebula', say: 'To hide a charge, a plasma must be much wider than its Debye length. The Orion Nebula is emptier than most vacuum chambers, but it is so vast that it passes easily. On the map, taller means more Debye lengths across.' },
      { title: 'Test 2: are there enough electrons?', art: 'share', id: 'jupiter', lens: 'number', say: 'Hiding a charge is teamwork, so many electrons must be within one Debye length of it. Inside Jupiter they are so tightly packed that the Debye length is shorter than the gap between two electrons. The simple picture fails there.' },
      { title: 'Test 3: can it swing freely?', art: 'swing', id: 'neon', say: 'Push the electrons and they should swing back and forth. Hitting gas spoils it. Around a returning spacecraft they swing many times. In a neon sign they manage about one swing. In a candle flame they hit gas so often that they only creep back.' },
      { title: 'Putting it together', art: 'verdict', look: ['nebula', 'tokamak', 'neon', 'flame', 'jupiter'], say: 'A tick is a clear pass, a dash is only just, and a cross is a fail. Being a plasma is a matter of degree. Click any plasma on the map to see how it does.' },
    ],
  },
  {
    id: 'radio',
    name: 'Why radio goes silent',
    steps: [
      { title: 'Electrons have a rhythm', art: 'spring', lens: 'frequency', look: [], say: 'Pull the electrons to one side and the ions pull them back. They swing at one particular rate, the plasma frequency. It depends only on how many electrons there are, so the lines on the floor now run straight from front to back.' },
      { title: 'Slow waves bounce, fast waves pass', art: 'compare', id: 'ionosphere', lens: 'frequency', say: 'A wave shakes the electrons. If it is slower than their own rhythm, they keep up and throw it back. If it is faster, they cannot follow, and it goes on through.' },
      { title: 'AM radio bounces off the sky', art: 'sky-am', id: 'ionosphere', f: 1e6, say: 'AM radio is slower than the electrons of the ionosphere, a thin plasma high above us. It bounces, and comes down far beyond the horizon. That is how distant stations are heard, best of all at night.' },
      { title: 'FM radio does not', art: 'sky-fm', id: 'ionosphere', f: 1e8, say: 'FM radio is a hundred times faster. It goes straight through and never comes back, so you can hear an FM station only about as far as its mast can see.' },
      { title: 'A spacecraft inside its own plasma', art: 'craft-low', id: 'reentry', f: 2.4e9, say: 'A returning capsule heats the air into a plasma about a million times denser than the ionosphere. Now even a 2.4 GHz signal is too slow. It bounces off, and for a few minutes the crew are out of contact.' },
      { title: 'One way round it', art: 'craft-high', id: 'reentry', f: 3e10, say: 'At 30 GHz the signal is faster than the electrons and gets through. The crew can also talk to a satellite above them, through the thinner plasma behind the capsule.' },
      { title: 'Thin plasmas leak', art: 'leaky', id: 'neon', f: 1e6, say: 'AM radio is slower than the electrons in a neon tube too, but most of it gets through. There are too few electrons across such a thin tube to stop the wave.' },
      { title: 'What about light?', art: 'tally', lens: 'frequency', f: 5.635e14, say: 'Light is so fast that almost no plasma can stop it. Only the densest matter here stops green light. The centre of the Sun and a fusion capsule bounce it back, and the inside of Jupiter soaks it up. Everything else here lets it through.' },
    ],
  },
  {
    id: 'fusion',
    name: 'Three ways to fusion',
    steps: [
      { title: 'Why it has to be so hot', art: 'collide', show: 'fusion', say: 'Nuclei all have positive charge, so they push each other away. Only if they meet very fast do they get close enough to fuse. So the fuel must be hot, there must be enough of it, and it must stay together. Here are three ways.' },
      { title: 'The Sun uses its weight', art: 'gravity', id: 'sun-core', say: 'The Sun is so heavy that its own gravity holds the hot gas in. Its centre is cooler than a fusion reactor and burns very slowly, but it is huge and has billions of years.' },
      { title: 'A tokamak uses magnets', art: 'field', id: 'tokamak', say: 'A charged particle cannot fly straight across a magnetic field. It circles round it. So a strong field keeps the fuel off the wall. The fuel is far thinner than air, so it must be much hotter than the Sun’s centre and held for seconds.' },
      { title: 'Lasers squeeze it', art: 'squeeze', id: 'icf', say: 'Laser fusion does not hold the fuel at all. It crushes a tiny capsule so hard that the fuel burns before it has time to fly apart.' },
      { title: 'Three ways to share the work', art: 'trade', show: 'fusion', height: 'pressure', say: 'The Sun is coolest but holds on longest. The tokamak has the least pressure, so it needs heat and time. The laser has almost no time, so it needs enormous pressure. On the map, taller now means more pressure.' },
    ],
  },
];
export const tourById = new Map(TOURS.map((t) => [t.id, t]));
