// Everything Santa says when a button is pressed. These are the defaults; HR can change any of them
// on the admin page ("What Santa says"), which saves them with the people list.
// Each entry has several lines: Santa picks one at random each time.
// Placeholders: {name} = first name, {fullname} = full name, {prize} = the gift.
const SANTA_LINES_DEFAULT = [
  { key: 'greeting', group: 'Buttons', label: '🎅 Ho Ho Ho greeting button', lines: [
    'Ho ho ho! Merry Christmas everyone! Are you ready for some games? Play well, and maybe Santa will call your name!'] },
  { key: 'voiceTest', group: 'Buttons', label: '🔊 Voice test', lines: [
    'Ho ho ho! This is my new voice. Merry Christmas, everyone!'] },
  { key: 'drumroll', group: 'Winners', label: '🥁 Drumroll reveal (while the names spin)', lines: [
    'And the answer is…'] },
  { key: 'revealLine', group: 'Winners', label: '🎉 After drumroll reveal (general line for every employee)', lines: [
    'Ho... Ho... Hooo...! Chalooo, ab aap aage aaooo aur apna gift collect karo! Aur haan, gift kholke humein bhi dikhaooo ki aapke Secret Santa ne aapko kya surprise diya hai!'] },
  { key: 'giftAsk', group: 'Gift reveal', label: '🎁 While the gift box shakes', vars: '{name}', lines: [
    'What could be inside this present? Let\'s find out!'] },
  { key: 'giftReveal', group: 'Gift reveal', label: '🎁 After the gift opens', vars: '{prize} {name}', lines: [
    'Ho ho ho! Look at that! It\'s a {prize}! Enjoy it, {name}! Merry Christmas!'] },
  { key: 'wheelSpin', group: 'Spin the wheel', label: '🎡 While the wheel spins', lines: [
    'Round and round she goes! Where she stops, nobody knows!',
    'Spin, spin, spin! Who will Santa\'s wheel choose?',
    'Ho ho ho! Let\'s spin the magic wheel!'] },
  { key: 'wheelWin', group: 'Spin the wheel', label: '🎡 When the wheel stops', vars: '{fullname} {name}', lines: [
    'The wheel has spoken! It\'s {fullname}! Ho ho ho!'] },
  { key: 'timerStart', group: 'Game timer', label: '⏱️ Timer starts', lines: [
    'Ready, set, go! Show me what you\'ve got, elves!', 'The clock is ticking! Go go go!', 'Let the game begin! Ho ho ho!'] },
  { key: 'timerHalf', group: 'Game timer', label: '⏱️ Halfway (timers of 90 seconds or more)', lines: [
    'Halfway there! Keep going, elves!', 'Half the time is gone! Faster, faster!'] },
  { key: 'timer60', group: 'Game timer', label: '⏱️ One minute left', lines: [
    'One minute left! Santa is watching!', 'Sixty seconds to go! Don\'t give up now!'] },
  { key: 'timer30', group: 'Game timer', label: '⏱️ Thirty seconds left', lines: [
    'Thirty seconds left! Hurry up, elves!', 'Only thirty seconds! Pick up the pace!'] },
  { key: 'timer10', group: 'Game timer', label: '⏱️ Ten seconds left', lines: [
    'Ten seconds! Ho ho hurry!', 'Final ten seconds! Give it everything!'] },
  { key: 'timerEnd', group: 'Game timer', label: '⏱️ Time\'s up', lines: [
    'Time\'s up! Hands off, elves!', 'Time\'s up! Ho ho ho, what a game!', 'Stop! Time is up! Great job, everyone!'] },
  { key: 'dance', group: 'Show', label: '💃 Dance mode starts', lines: [
    'Ho ho ho! Let\'s dance!', 'Everybody dance! Reindeer, hit it!', 'Time to shake that belly! Ho ho ho!'] },
  { key: 'jokes', group: 'Show', label: '😂 Jokes', hint: 'One joke per line: the question, then a | and the punchline.', lines: [
    'What do you call Santa\'s little helpers? | Subordinate clauses!',
    'Why is Santa so good at karate? | Because he has a black belt!',
    'What do snowmen eat for breakfast? | Frosted flakes!',
    'Why did the Christmas tree go to the barber? | It needed a little trim!',
    'What do you call a broke Santa? | Saint Nickel-less!',
    'How does a sheep say Merry Christmas? | Fleece Navidad!',
    'What is Santa\'s favourite type of music? | Wrap music!',
    'Why was the snowman looking through the carrots? | He was picking his nose!',
    'What do elves learn in school? | The elf-abet!',
    'What do you get if you cross a snowman and a vampire? | Frostbite!',
    'Why does Santa go down the chimney? | Because it soots him!',
    'What did one Christmas light say to the other? | You light up my life!',
    'What do you call a cat on the beach at Christmas? | Sandy Claws!',
    'What is a reindeer\'s favourite game at a party? | Stable tennis!',
    'Why did Rudolph get a bad report card? | Because he went down in history!',
    'What do you call an elf who sings? | A wrapper!',
    'How do Christmas trees get their emails? | They log on!',
    'What did the stamp say to the Christmas card? | Stick with me and we\'ll go places!',
    'Why are Christmas trees so bad at sewing? | They always drop their needles!',
    'What does Santa do in his garden? | He hoe hoe hoes!',
    'Who delivers presents to baby sharks at Christmas? | Santa Jaws!',
    'What is a snowman\'s favourite snack? | Ice crispies!',
    'Why did the turkey join the band? | Because it had the drumsticks!',
    'What do you call a reindeer with no eyes? | No eye deer!',
    'How does Santa keep track of all the fireplaces he visits? | He keeps a log!',
    'What do you call a snowman in July? | A puddle!'] },
  { key: 'jokeEnd', group: 'Show', label: '😂 After the punchline', lines: [
    'Ho ho ho! Get it?', 'Ho ho ho ho! I crack myself up!', 'Ha ha! Mrs. Claus never laughs at that one.'] },
  { key: 'hype', group: 'Show', label: '📱 When lots of phone reactions arrive', lines: [
    'Wow! Listen to this crowd! Ho ho ho!', 'Ho ho ho! I can feel the love!', 'What an amazing crowd! Santa loves you all!',
    'Woo hoo! Keep those reactions coming!', 'Ho ho ho! You are the best elves in the world!'] },
];

const SantaLines = (() => {
  let custom = {};
  const def = (k) => (SANTA_LINES_DEFAULT.find((d) => d.key === k) || { lines: [''] }).lines;
  function get(k) {
    const c = custom[k];
    const list = Array.isArray(c) ? c.map((s) => String(s).trim()).filter(Boolean) : [];
    return list.length ? list : def(k);
  }
  function fill(text, vars = {}) {
    return text.replace(/\{(name|fullname|prize)\}/g, (_, v) => (vars[v] != null && vars[v] !== '' ? vars[v] : v === 'prize' ? 'present' : 'everyone'));
  }
  const pick = (k, vars) => { const l = get(k); return fill(l[(Math.random() * l.length) | 0], vars); };
  return { set: (l) => { custom = l && typeof l === 'object' ? l : {}; }, get, pick, fill, defaults: SANTA_LINES_DEFAULT };
})();
