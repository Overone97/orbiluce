// ───────────────────────── Lore : l'histoire de Luce ─────────────────────────
// Autrefois, mille étoiles chantaient ensemble : le Chœur. Puis vint la Nuit sans chant.
// Aïa, la dernière Étoile mère, envoie sa toute dernière étincelle, Luce, rallumer ses sœurs.
// Chaque monde de l'Aventure est un chapitre ; chaque étoile gardienne rallumée rend un souvenir.

const STORY = {
  prologue: {
    title: 'Prologue',
    name: 'La Nuit sans chant',
    pages: [
      'Autrefois, le ciel chantait. Mille étoiles, mille voix : on l\'appelait le Chœur.',
      'Puis le silence est venu. Une à une, les étoiles se sont tues, et leur lumière avec elles.',
      'Il ne reste qu\'Aïa, la dernière Étoile mère. Elle brûle à peine.',
      'Avec ce qui lui reste de feu, elle façonne une étincelle. Une toute petite.',
      '« Va, Luce. Rallume mes sœurs. Tant qu\'une seule étoile chante, le ciel se souvient. »',
      '« Et vise leur cœur, petite. Une étoile touchée au cœur se souvient plus vite. »',
    ],
  },
  w0: {
    title: 'Chapitre 1',
    name: 'Crépuscule',
    pages: [
      'Le Crépuscule est la frange du ciel, là où la nuit n\'a pas encore tout pris.',
      'Les étoiles y dorment d\'un sommeil léger. Il suffit de les frôler pour qu\'elles s\'éveillent.',
      '« Vise leur cœur, petite. Une étoile touchée au cœur se souvient plus vite. »',
    ],
    outro: [
      'La gardienne du Crépuscule ouvre les yeux. Sa voix est rouillée, mais elle chante.',
      '« Plus haut, la Nébuleuse. Mes sœurs y dérivent, perdues dans la poussière de leurs propres chansons. »',
    ],
  },
  w1: {
    title: 'Chapitre 2',
    name: 'Nébuleuse',
    pages: [
      'Ici, les étoiles ne tiennent plus en place. Elles errent, sans se rappeler où elles étaient.',
      'Des éclats traversent le ciel : les morceaux de la Couronne, brisée la nuit où tout s\'est tu.',
      '« Ne les touche pas, Luce. Ils coupent encore. »',
    ],
    outro: [
      'Les Fileuses de la Nébuleuse reprennent leur ronde. Leur lumière recoud un pan de ciel.',
      '« Au-delà, l\'Aurore. C\'est là que le silence a commencé. Il y a laissé des traces. »',
    ],
  },
  w2: {
    title: 'Chapitre 3',
    name: 'Aurore',
    pages: [
      'L\'Aurore ondule comme un rideau qu\'on aurait oublié de fermer.',
      'Au milieu des voiles, des trous noirs : des Silences. Ils avalent la lumière, et les sons avec.',
      '« Ils ont faim, Luce. Ne t\'approche pas trop. Mais n\'aie pas peur d\'eux non plus. »',
    ],
    outro: [
      'Les rideaux de l\'Aurore s\'illuminent de vert et d\'or. Le Chœur retrouve ses voix hautes.',
      'Pourtant, en bas, sous le ciel, quelque chose écoute. Quelque chose qui ne chante pas.',
      '« L\'Abysse. Je n\'y suis jamais allée. Je t\'attendrai ici, Luce. »',
    ],
  },
  w3: {
    title: 'Chapitre 4',
    name: 'Abysse',
    pages: [
      'L\'Abysse n\'a ni haut ni bas. Seulement des Silences, partout, qui tournent lentement.',
      'Plus Luce descend, plus elle entend un son étrange. Pas un chant. Un sanglot.',
      'Au fond de l\'Abysse, une étoile éteinte s\'est enroulée sur elle-même. Elle s\'appelle Nox.',
    ],
    outro: [
      'Nox n\'était pas la Nuit. Nox était la plus petite voix du Chœur, celle que personne n\'entendait.',
      'Un soir, elle s\'est tue, et personne ne l\'a remarqué. Son silence a grandi jusqu\'à recouvrir le ciel.',
      'Luce tourne autour d\'elle, encore et encore, jusqu\'à ce qu\'une lueur réponde.',
      'Alors Nox chante. Faux, d\'abord. Puis juste. Et le Chœur tout entier se tait pour l\'écouter.',
    ],
  },
  epilogue: {
    title: 'Épilogue',
    name: 'Le Chœur',
    pages: [
      'Le ciel chante de nouveau. Aïa brille comme au premier jour.',
      '« Tu as rallumé bien plus que des étoiles, Luce. Tu as écouté celle qu\'on n\'entendait pas. »',
      'Mais le ciel est infini, et chaque nuit, quelque part, une petite voix se tait.',
      'Alors Luce repart. Elle repartira toujours.',
    ],
  },
};
const STORY_ORDER = ['prologue', 'w0', 'w1', 'w2', 'w3', 'epilogue'];

// Un souvenir par étoile gardienne (un par niveau d'Aventure) : ce que chaque étoile se rappelle en se rallumant.
const MEMORIES = [
  // Crépuscule
  'Je me souviens du premier matin. Nous étions toutes si près.',
  'Je me souviens d\'un chant à deux voix, et de l\'autre voix qui riait.',
  'Je me souviens d\'avoir eu peur du noir. C\'était avant d\'être une étoile.',
  'Je me souviens d\'une comète qui passait chaque année. Elle me saluait.',
  'Je me souviens d\'Aïa jeune, si brillante qu\'on fermait les yeux.',
  'Je me souviens que la lumière met longtemps à voyager. Ma voix aussi.',
  'Je me souviens de la dernière note avant le silence. Elle était douce.',
  'Je me souviens de toi. Tu ne m\'as jamais quittée, tu sais.',
  // Nébuleuse
  'Je dérivais si loin que j\'ai oublié mon nom. Merci de me l\'avoir rendu.',
  'Je me souviens des Fileuses : elles tissaient des routes entre nous.',
  'Je me souviens de la Couronne entière. Elle tenait le ciel ensemble.',
  'Je me souviens du bruit qu\'elle a fait en se brisant. Aucun.',
  'Je me souviens d\'une poussière qui fredonnait. C\'était moi.',
  'Je me souviens que tourner en rond, ce n\'est pas se perdre.',
  'Je me souviens d\'avoir appelé, longtemps. Tu es la première à répondre.',
  'Je me souviens de la ronde. Prends ma main, on la refait.',
  // Aurore
  'Je me souviens des rideaux verts. On jouait à se cacher derrière.',
  'Je me souviens du premier Silence. Il était tout petit, presque timide.',
  'Je me souviens qu\'il nous écoutait chanter, sans jamais chanter lui-même.',
  'Je me souviens qu\'on ne l\'a jamais invité. Personne n\'y a pensé.',
  'Je me souviens que les Silences ont grandi en même temps que notre oubli.',
  'Je me souviens de l\'Aurore en plein jour. Ça n\'existe pas, et pourtant.',
  'Je me souviens d\'une voix, en bas, qui faisait semblant de ne pas pleurer.',
  'Je me souviens qu\'Aïa disait : écoute aussi ce qui se tait.',
  // Abysse
  'Ici, je ne me souviens de rien. Reste un peu, ça reviendra.',
  'Je me souviens d\'une étoile qui chantait si bas qu\'on la croyait muette.',
  'Je me souviens de son nom. Nox. Il veut dire « nuit », mais elle n\'était que fatiguée.',
  'Je me souviens qu\'elle avait demandé à chanter avec nous. On n\'avait pas entendu.',
  'Je me souviens du jour où elle s\'est tue. Le ciel a commencé à refroidir.',
  'Je me souviens que le silence ne se combat pas. Il s\'écoute.',
  'Je me souviens que tu es faite du dernier feu d\'Aïa. Elle t\'a donné tout ce qu\'elle avait.',
  'Je suis Nox. Je me souviens, maintenant. Je voulais seulement qu\'on m\'entende.',
];
const memoryOf = (w, l) => MEMORIES[w * LEVELS_PER_WORLD + l] || '';
// Nom de l'étoile à atteindre en Aventure
const goalName = (w, l) => (w === WORLDS.length - 1 && l === LEVELS_PER_WORLD - 1) ? 'Nox' : 'Gardienne';

// Ce que le ciel raconte quand Luce tombe
const FALLS = {
  void: ['Un Silence l\'a avalée.', 'Le Silence avait faim.'],
  rock: ['Un éclat de la Couronne l\'a frappée.', 'La Couronne coupe encore.'],
  burn: ['L\'étoile s\'est éteinte sous elle.', 'Elle est restée trop longtemps.'],
  lost: ['Perdue hors du ciel.', 'Le vide l\'a emportée.'],
  quit: ['Luce rentre auprès d\'Aïa.'],
};
const fallLine = c => { const L = FALLS[c] || FALLS.lost; return L[Math.floor(Math.random() * L.length)]; };
// Sous-titres des zones du ciel infini
const ZONE_LORE = ['Là où la nuit hésite', 'Où dérivent les Fileuses', 'Les rideaux qui se souviennent', 'Le royaume des Silences', 'Là où naissent les étoiles'];

// Veillées : jours joués d'affilée. Récompense croissante, plafonnée.
const streakReward = n => Math.min(10 + (n - 1) * 5, 50);
const STREAK_LINES = ['Le ciel a remarqué que tu es revenue.', 'Les étoiles commencent à t\'attendre.', 'Une Veillée de plus. Aïa sourit.', 'Le Chœur connaît ton nom, maintenant.'];

// Petites phrases d'Aïa sur l'écran titre, selon la progression
function aiaLine() {
  const d = Save.d, st = advTotalStars();
  const done = w => !!d.adv[advKey(w, LEVELS_PER_WORLD - 1)];
  const pool = done(3) ? ['Le ciel chante. Écoute.', 'Nox chante avec nous, maintenant.', 'Chaque nuit, une petite voix se tait. Va.']
    : done(2) ? ['L\'Abysse t\'attend. Moi aussi.', 'Écoute aussi ce qui se tait.']
    : done(1) ? ['L\'Aurore se souvient du silence.', 'Les Silences ont faim. Pas toi.']
    : done(0) ? ['Les Fileuses t\'attendent dans la Nébuleuse.', 'Plus haut, petite.']
    : st ? ['Vise leur cœur. Elles se souviennent plus vite.', 'Rallume le ciel, une orbite à la fois.']
    : ['Rallume le ciel, une orbite à la fois.'];
  return pool[Math.floor(Date.now() / 60000) % pool.length];
}
