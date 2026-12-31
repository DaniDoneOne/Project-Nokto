/** What NOKTO knows from the start: settled facts that do not go out of date, by subject. Each line is "title: fact". */
const SUBJECTS: Record<string, string> = {
  "Black holes and stars": `Event horizon: The boundary around a black hole from which nothing, not even light, can return.
Schwarzschild radius: The size below which a mass becomes a black hole. For the Sun it is about 3 km, for the Earth about 9 mm.
Accretion disk: Gas that spirals into a black hole heats up by friction to millions of degrees and shines brightly before it falls in.
Hawking radiation: Black holes should slowly lose mass by giving off heat. The larger the hole, the colder and slower. It has not been observed yet.
Sagittarius A*: The black hole in the middle of the Milky Way. It has about 4 million times the mass of the Sun.
First picture of a black hole: The Event Horizon Telescope showed the shadow of M87* in April 2019.
Neutron star: What is left of a collapsed star, about 20 km wide. A teaspoon of it would weigh roughly a billion tonnes.
Supernova: The explosion of a star. For some weeks it can outshine a whole galaxy, and it spreads heavy elements into space.
Red giant: In about 5 billion years the Sun runs out of hydrogen in its core and swells into a red giant.
Light year: The distance that light travels in a year, about 9.46 trillion km. It measures distance, not time.`,
  "The solar system": `Order of the planets: Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune.
Hottest planet: Venus, at about 465 °C. Its thick carbon dioxide air traps heat, so it is hotter than Mercury.
Largest planet: Jupiter. It has more than twice the mass of all other planets together.
Olympus Mons: The highest known volcano on any planet, on Mars, about 22 km high.
Saturn's rings: Mostly water ice, very wide but in most places only tens of metres thick.
Distance to the Moon: About 384,400 km on average. Light needs 1.3 seconds for it.
Distance to the Sun: About 150 million km, or one astronomical unit. Light needs about 8 minutes and 20 seconds.
Pluto: A dwarf planet since 2006, because it has not cleared other objects from its orbit.
Europa: A moon of Jupiter with an ocean of liquid water under its ice. It is one of the best places to look for life.
Why seasons happen: The axis of the Earth is tilted by about 23.4 degrees. The distance to the Sun is not the reason.`,
  "Space travel": `Sputnik 1: The first artificial satellite, launched by the Soviet Union on 4 October 1957.
First human in space: Yuri Gagarin, on 12 April 1961.
First steps on the Moon: Neil Armstrong and Buzz Aldrin, with Apollo 11 on 20 July 1969.
Voyager 1: Launched in 1977. It entered interstellar space in 2012 and is the most distant object made by people.
Escape velocity: To leave the Earth without further thrust, something has to reach about 11.2 km per second.
Low Earth orbit: The space station circles about 400 km up at about 28,000 km per hour, once every 90 minutes or so.
Why astronauts float: Gravity up there is still about 90 percent as strong. They float because they are falling around the Earth.
Hubble telescope: In orbit since 1990. Its images helped to measure how fast the universe expands.
James Webb telescope: Launched in December 2021. It sees infrared light, about 1.5 million km from the Earth.
Rocket principle: A rocket pushes gas out backwards, and the gas pushes the rocket forward. It needs no air to push against.`,
  "Physics": `Speed of light: Exactly 299,792,458 metres per second in a vacuum. Nothing that carries information is faster.
Newton's laws: Things keep their motion unless a force acts. Force is mass times acceleration. Every action has an equal, opposite reaction.
E = mc²: Mass and energy are the same thing in two forms. A little mass holds an enormous amount of energy.
Entropy: In a closed system disorder never shrinks on the whole. This is the second law of thermodynamics.
Absolute zero: −273.15 °C, the lowest possible temperature.
Time dilation: Moving clocks and clocks in strong gravity run slower. Navigation satellites have to correct for it.
Uncertainty principle: The position and momentum of a particle cannot both be known exactly at the same time.
Four forces: Gravity, electromagnetism, and the strong and the weak nuclear force.
Quantum entanglement: Two particles can share one state. Measuring one tells about the other, but it cannot send messages faster than light.
Dark matter: Galaxies turn as if they held far more mass than can be seen. About 27 percent of the universe seems to be dark matter.`,
  "Chemistry": `Periodic table: 118 known elements, ordered by the number of protons in the nucleus.
Water: Two hydrogen atoms and one oxygen atom. It is densest at 4 °C, so ice floats.
pH scale: Below 7 is acidic, 7 is neutral, above 7 is basic. Each step means ten times more or less.
Most common element: Hydrogen makes up about three quarters of the ordinary matter in the universe, by mass.
Noble gases: Helium, neon, argon, krypton, xenon and radon hardly react, because their outer shells are full.
Catalyst: Speeds a reaction up without being used up itself.
Diamond and graphite: Both are pure carbon. Only the arrangement of the atoms differs.
Rust: Iron oxide that forms when iron meets oxygen and water.
Avogadro number: 6.022 × 10²³ particles make one mole.
Air: About 78 percent nitrogen, 21 percent oxygen, a bit less than 1 percent argon, and about 0.04 percent carbon dioxide.`,
  "The human body": `Bones: An adult has 206. A baby is born with around 270, and some of them grow together.
Heart: Beats about 100,000 times a day.
Largest organ: The skin, about 1.5 to 2 square metres in an adult.
Brain: About 2 percent of the weight of the body, but it uses about 20 percent of the energy.
DNA: Human DNA has about 3 billion base pairs. Two people share about 99.9 percent of it.
Red blood cells: Live for about 120 days and carry oxygen with haemoglobin.
Body temperature: About 36.5 to 37.5 °C is normal.
Smallest bone: The stapes in the middle ear, about 3 mm long.
Sleep: Adults need about 7 to 9 hours. During sleep the brain sorts and strengthens memories.
Immune memory: After an infection or a vaccine some cells remember the germ and react faster the next time.`,
  "Life and evolution": `Natural selection: Those who fit their surroundings better have more offspring, so their traits spread.
Origin of species: Charles Darwin published his book on evolution in 1859.
Oldest signs of life: At least about 3.5 billion years old.
Mitochondria: Give cells their energy. They descend from bacteria that once moved into larger cells.
Photosynthesis: Plants turn light, water and carbon dioxide into sugar and oxygen.
End of the dinosaurs: An asteroid struck near today's Yucatán about 66 million years ago. Birds are the dinosaurs that survived.
Largest animal ever: The blue whale, up to about 30 metres long.
CRISPR: A tool taken from bacteria that cuts DNA at a chosen place. It won the Nobel Prize in Chemistry in 2020.
Fungi: Closer relatives of animals than of plants.
Viruses: Cannot multiply alone. They need the machinery of a living cell.`,
  "Animals": `Octopus: Has three hearts, blue blood, and most of its nerve cells in its arms.
Fastest land animal: The cheetah, at up to around 100 km per hour over short distances.
Fastest bird: The peregrine falcon dives at more than 300 km per hour.
Tardigrade: A tiny animal that survives drying out, great cold, and even open space for a while.
Honeybees: Tell each other with a dance where the flowers are.
Malayan tiger: The national animal of Malaysia, critically endangered.
Orangutans: Great apes that live only on Borneo and Sumatra.
Bats: The only mammals that can truly fly. Many find their way with echoes.
Crows: Make tools and remember human faces.
Axolotl: A salamander that grows back lost legs and even parts of its heart and brain.`,
  "The Earth": `Layers of the Earth: Crust, mantle, liquid outer core, and solid inner core, which is about as hot as the surface of the Sun.
Age of the Earth: About 4.54 billion years.
Highest mountain: Mount Everest, 8,849 metres above the sea.
Deepest place: The Challenger Deep in the Mariana Trench, almost 11 km down.
Plate tectonics: The crust is broken into plates that move a few centimetres a year. This makes mountains, earthquakes and volcanoes.
Water on Earth: About 71 percent of the surface. Only about 2.5 percent of all water is fresh.
Largest desert: Antarctica. The Sahara is the largest hot desert.
Ozone layer: Sits about 15 to 35 km up and holds back most of the harmful ultraviolet light.
Greenhouse effect: Gases such as carbon dioxide let sunlight in and hold heat back. More of them make the Earth warmer.
Magnetic field: Made by moving molten iron in the outer core. It turns the solar wind aside.`,
  "Geography": `Largest country: Russia, about 17 million square km.
Longest rivers: The Nile and the Amazon, both more than 6,400 km. Which one is longer depends on how it is measured.
Largest ocean: The Pacific. It is larger than all land together.
Smallest country: Vatican City, about 0.44 square km.
Largest island: Greenland. Australia counts as a continent.
Borneo: The third largest island, shared by Malaysia, Indonesia and Brunei.
Highest waterfall: Angel Falls in Venezuela, 979 metres.
Strait of Malacca: One of the busiest shipping lanes, between the Malay Peninsula and Sumatra.
Ring of Fire: A belt around the Pacific with most of the world's volcanoes and earthquakes.
Baikal: The deepest lake, in Siberia. It holds about a fifth of the unfrozen fresh water on the surface.`,
  "Malaysia": `Independence: Malaya became independent on 31 August 1957.
Malaysia Day: On 16 September 1963 Malaya, Sabah, Sarawak and Singapore formed Malaysia. Singapore left in 1965.
States: Thirteen states and three federal territories: Kuala Lumpur, Putrajaya and Labuan.
Petronas Towers: 452 metres high. They were the tallest buildings in the world from 1998 to 2004.
Rukun Negara: The five national principles, announced in 1970.
Mount Kinabalu: 4,095 metres, in Sabah. The highest mountain in Malaysia.
Nasi lemak: Rice cooked in coconut milk, with sambal, anchovies, peanuts, egg and cucumber.
King of Malaysia: The Yang di-Pertuan Agong is chosen by the nine Malay rulers for five years.
Malacca Sultanate: A powerful trading state from about 1400 until the Portuguese took it in 1511.
Jalur Gemilang: The national flag. Its 14 stripes and the 14-pointed star stand for the states and the federal government.`,
  "Ancient history": `Writing: Began in Mesopotamia about 3200 BC, with marks in clay.
Great Pyramid: Built for the pharaoh Khufu around 2560 BC. It was the tallest building for more than 3,800 years.
Code of Hammurabi: Babylonian laws from about 1750 BC, among the oldest written ones.
Athenian democracy: From about 508 BC free male citizens voted on laws themselves.
Alexander the Great: Built an empire from Greece to India before he died in 323 BC, 32 years old.
Great Wall of China: Built and rebuilt over about two thousand years. It cannot be seen from the Moon.
Fall of Rome: The western empire ended in 476. The eastern one lasted until 1453.
Silk Road: Trade routes that joined China with the Mediterranean for more than a thousand years.
Rosetta Stone: One text in three scripts. It let Champollion read hieroglyphs in 1822.
Library of Alexandria: Tried to collect all the books of the world. It declined over centuries rather than in one fire.`,
  "Modern history": `Printing press: Johannes Gutenberg printed with movable metal type in Europe around 1450.
French Revolution: Began in 1789 and ended the old rule of king and nobles.
Industrial Revolution: Started in Britain in the 18th century with coal, steam and textile machines.
First World War: From 1914 to 1918.
Second World War: From 1939 to 1945, the deadliest war in history.
United Nations: Founded on 24 October 1945, to keep peace after the war.
Decolonisation: Between 1945 and 1975 most colonies in Asia and Africa became independent.
Berlin Wall: Built in 1961, opened on 9 November 1989.
End of apartheid: Nelson Mandela became president of South Africa in 1994, after its first election open to all.
End of the Soviet Union: It was dissolved in December 1991.`,
  "Mathematics": `Pi: The circumference of a circle divided by its diameter, about 3.14159. Its digits never end or repeat.
Pythagoras: In a right triangle a² + b² = c², where c is the side across from the right angle.
Prime numbers: Divisible only by 1 and themselves. There are infinitely many, as Euclid proved.
Zero: Indian mathematicians treated it as a number of its own by the 7th century.
Euler's number: e, about 2.71828, the base of natural growth.
Fibonacci numbers: Each is the sum of the two before it: 1, 1, 2, 3, 5, 8, 13.
Golden ratio: About 1.618. Neighbouring Fibonacci numbers come ever closer to it.
Derivative: How fast something changes at one moment. The integral adds such changes up again.
Bayes' theorem: Tells how to change a belief when new evidence arrives.
Gödel's theorem: Any consistent system rich enough for arithmetic has true statements that it cannot prove.`,
  "Computers": `Turing machine: Alan Turing's idea from 1936 of a simple machine that can compute anything computable.
Binary: Computers store everything as zeros and ones. Eight bits make a byte.
Transistor: Invented at Bell Labs in 1947. A modern chip holds billions.
Moore's law: Gordon Moore saw that the number of transistors on a chip doubles about every two years.
CPU and GPU: A CPU has a few fast cores for varied work. A GPU has thousands of small ones for the same work on much data.
RAM: Fast memory that forgets everything without power. An SSD keeps it.
First programmer: Ada Lovelace published an algorithm for Babbage's Analytical Engine in 1843.
Operating system: Shares processor, memory and devices among programs. Examples are Windows, Linux and macOS.
Cache: A small fast store for what is needed often.
Quantum computer: Uses qubits, which can be in a mix of 0 and 1. It is faster only for certain problems.`,
  "Programming": `Big O: Describes how the work grows with the input. Binary search is O(log n), good sorting is O(n log n).
Hash table: Finds a value by its key in about constant time.
Recursion: A function that calls itself with a smaller problem until the answer is simple.
Git: Version control that Linus Torvalds wrote in 2005. Commits are snapshots, and branches are cheap.
Compiled and interpreted: Compiled programs are translated before they run, interpreted ones while they run.
API: The agreed way for one program to use another.
SQL injection: Text from users that is glued into a query can become a command. Use parameters instead.
Race condition: The result depends on which of two things happens first. Locks or one owner of the data prevent it.
TypeScript: JavaScript with types that are checked before the program runs.
Unit test: Checks one small piece alone, so that a change that breaks it is noticed at once.`,
  "Artificial intelligence": `Machine learning: Programs that learn from examples instead of being told each rule.
Neural network: Layers of simple units with weights. Training changes the weights to make the error smaller.
Transformer: The design behind language models, from the paper "Attention Is All You Need" of 2017.
Token: The piece of text that a language model reads and writes, often a part of a word.
Hallucination: A model says something false that sounds right. Sources and checks help against it.
Turing test: From 1950. A machine passes when its written answers cannot be told from a person's.
Overfitting: A model that has learned its examples by heart does badly on new ones.
Reinforcement learning: Learning by trying and getting rewards. AlphaGo beat Lee Sedol at Go with it in 2016.
Agent: An AI that plans, uses tools, looks at the result, and goes on until the job is done.
Embedding: A list of numbers that stands for a meaning. Similar meanings lie close together.`,
  "The internet": `World Wide Web: Invented by Tim Berners-Lee at CERN in 1989. It is one service on the older internet.
ARPANET: The forerunner of the internet. Its first message was sent on 29 October 1969.
DNS: Turns names such as example.com into IP addresses.
HTTPS: HTTP inside encryption, so that others on the way can neither read nor change it.
IP address: IPv4 has about 4.3 billion addresses, which is too few. IPv6 has 2 to the power of 128.
TCP and UDP: TCP makes sure that everything arrives in order. UDP is quicker but gives no such promise.
Submarine cables: Carry more than 95 percent of the traffic between continents.
Phishing: Messages that pretend to be someone you trust. Check the address before you type a password.
Two-factor sign-in: A second proof besides the password. It stops most stolen passwords from working.
Latency: The time that a signal needs. Bandwidth is how much fits through at once.`,
  "Energy and engineering": `Solar cell: Light knocks electrons loose in silicon and so drives a current.
Nuclear fission: Splitting heavy atoms such as uranium-235 frees energy. This is how power stations work.
Nuclear fusion: Joining light atoms frees even more. It powers the Sun.
Battery: Ions move inside while electrons go around through the device. Solid-state cells replace the liquid inside with a solid.
Ohm's law: Voltage is current times resistance.
Alternating current: Changes direction 50 or 60 times a second. Transformers can easily change its voltage.
Heat pump: Moves heat instead of making it, so it gives several times the energy that it uses.
Bernoulli and lift: Wings turn air downwards, and the pressure above them is lower than below.
Tallest building: The Burj Khalifa in Dubai, 828 metres, finished in 2010.
Kardashev scale: Ranks civilisations by energy: of a planet, of a star, of a galaxy. We have not reached type I.`,
  "Medicine": `Penicillin: Alexander Fleming noticed in 1928 that a mould kills bacteria.
Antibiotics: Work against bacteria, not against viruses such as those of colds and flu.
First vaccine: Edward Jenner used cowpox against smallpox in 1796. Smallpox was declared gone in 1980.
Germ theory: Louis Pasteur and Robert Koch showed in the 19th century that microbes cause many diseases.
X-rays: Discovered by Wilhelm Röntgen in 1895.
Blood groups: A, B, AB and O, found by Karl Landsteiner in 1901. O negative red cells suit almost everybody.
Insulin: Lets sugar into cells. In type 1 diabetes the body no longer makes it.
Placebo effect: People can feel better from a treatment without an active ingredient, so trials compare with one.
Hand washing: Ignaz Semmelweis showed in 1847 that it saves lives in hospitals.
CPR: Push hard and fast in the middle of the chest, 100 to 120 times a minute, and call for help.`,
  "Psychology": `Working memory: Holds only a few things at a time, about four to seven.
Forgetting curve: Hermann Ebbinghaus showed that most is forgotten soon. Repeating at growing intervals keeps it.
Active recall: Testing yourself makes knowledge last longer than reading it again.
Confirmation bias: We notice what fits our opinion and overlook the rest.
Pavlov: Dogs learned to expect food at a sound. This is classical conditioning.
Maslow's needs: From food and safety to belonging, respect and becoming what one can be.
Dunning-Kruger effect: People with little skill in something often rate themselves too high.
Cognitive dissonance: The discomfort of holding two beliefs that clash, which makes us change one or explain it away.
Pomodoro technique: 25 minutes of work and 5 of rest, named after a kitchen timer.
Bystander effect: The more people watch, the less likely it is that one of them helps.`,
  "Economics and money": `Supply and demand: Prices rise when more people want something than there is, and fall when there is too much.
Inflation: Prices rise on the whole, so the same money buys less.
Compound interest: Interest on interest. At 7 percent a year money doubles in about ten years.
Rule of 72: Divide 72 by the yearly percentage to get the years until money doubles.
GDP: The value of all goods and services that a country makes in a year.
Opportunity cost: What you give up when you choose something else.
Diversification: Spreading money over many things, so that one loss does not ruin everything.
Central bank: Steers interest rates and the amount of money. In Malaysia it is Bank Negara.
Adam Smith: His book The Wealth of Nations from 1776 founded modern economics.
Bitcoin: Digital money without a bank, started in January 2009 by someone called Satoshi Nakamoto.`,
  "Philosophy": `Socratic method: Finding the truth by asking questions, as Socrates did.
Plato's cave: People who only see shadows take them for the real world.
I think, therefore I am: René Descartes looked for something that he could not doubt.
Categorical imperative: Kant: act only by rules that you could want everyone to follow.
Utilitarianism: The right action brings the most good to the most people. Bentham and Mill argued for it.
Stoicism: Care about what you can control and accept the rest. Epictetus, Seneca and Marcus Aurelius taught it.
Trolley problem: Is it right to turn a tram so that it kills one person instead of five?
Occam's razor: Of two explanations that fit equally well, prefer the simpler one.
Ship of Theseus: If every plank is replaced over time, is it still the same ship?
Existentialism: Sartre: existence comes before essence. We make ourselves by what we choose.`,
  "Art and music": `Mona Lisa: Painted by Leonardo da Vinci from about 1503. It hangs in the Louvre.
Starry Night: Vincent van Gogh painted it in 1889.
Guernica: Picasso's picture from 1937 against the bombing of a Basque town.
Renaissance: A new flowering of art and learning that began in Italy in the 14th century.
Beethoven: Wrote his Ninth Symphony when he was almost completely deaf.
Mozart: Wrote more than 600 works in 35 years.
Octave: A note one octave higher swings exactly twice as fast. The concert pitch A is 440 Hz.
Primary colours: Screens mix red, green and blue light. Printers mix cyan, magenta and yellow.
Batik: Cloth patterned with wax and dye, famous in Indonesia and Malaysia.
The Beatles: From Liverpool, active from 1960 to 1970, the best-selling band in history.`,
  "Books and stories": `Shakespeare: Wrote about 37 plays, among them Hamlet, Macbeth, and Romeo and Juliet.
Don Quixote: By Miguel de Cervantes, from 1605. It is often called the first modern novel.
Frankenstein: Mary Shelley was 18 when she began it. It was published in 1818.
1984: George Orwell's novel from 1949 about a state that watches everyone.
Three laws of robotics: Isaac Asimov's rules from 1942: do no harm, obey, protect yourself, in this order.
The Odyssey: Homer's poem about the ten-year way home of Odysseus.
One Thousand and One Nights: Scheherazade saves her life by telling a story every night.
Sherlock Holmes: Created by Arthur Conan Doyle in 1887.
The Tale of Genji: Written by Murasaki Shikibu in Japan about a thousand years ago.
Hero's journey: The hero leaves home, is tested, wins, and comes back changed. Joseph Campbell found it in many myths.`,
  "Everyday skills": `Boiling point: Water boils at 100 °C at sea level, and at lower temperatures on mountains.
Feynman technique: Explain something in simple words. Where you get stuck, learn more.
Spaced repetition: Repeat after a day, three days, a week, a month.
Strong password: Long beats complicated. Use a different one everywhere, and a password manager.
Backup rule 3-2-1: Three copies, on two kinds of storage, one of them in another place.
Rice: One part rice to about one and a half parts water, then let it rest for ten minutes.
Useful shortcuts: Win+V shows the clipboard history, Win+Shift+S takes a part of the screen, Ctrl+Shift+T reopens a tab.
Eisenhower matrix: Sort tasks by urgent and important. Do, plan, hand over, or drop.
Good presentation: One idea on each slide, few words, and practise aloud.
Fire safety: Never put water on burning oil. Turn off the heat and cover the pan with a lid.`,
};

export type Fact = { id: string; label: string; detail: string };
const slug = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** Ids stay the same, so knowledge that is still there is never added twice. */
export const KNOWLEDGE: Array<Fact & { facts: Fact[] }> = Object.entries(SUBJECTS).map(([label, lines]) => ({
  id: `know-${slug(label)}`, label, detail: `What NOKTO knows about ${label[0].toLowerCase()}${label.slice(1)}.`,
  facts: lines.split("\n").map((line) => { const at = line.indexOf(": "); return { id: `know-${slug(label)}-${slug(line.slice(0, at))}`, label: line.slice(0, at), detail: line.slice(at + 2) }; }),
}));
