/**
 * ============================================================================
 * SOURCE DE VÉRITÉ UNIQUE — CHEZ GUSTO
 * ============================================================================
 * Ce fichier est importé à la fois par le navigateur (app.js, recu.html,
 * staff.html) et par la fonction serverless Netlify (netlify/functions/api.mjs).
 * Modifiez uniquement ce fichier pour adapter le site à un autre restaurant.
 * ============================================================================
 */

export default {
  resto: {
    name: "Chez Gusto",
    tagline:
      "Cuisine congolaise authentique et grillades au feu de bois, préparées à la minute au cœur de Brazzaville.",
    address: "19 avenue de la Paix, Brazzaville",
    maps: "https://www.google.com/maps/search/?api=1&query=19+avenue+de+la+Paix+Brazzaville+Congo",
    wa: "242056423090",
    tel: "+242 05 642 30 90",
    open: 10,
    close: 22,
    delivery: 1000,
    momo: "+242 05 642 30 90",
    airtel: "+242 05 642 30 90"
  },

  /* Format : [id, catégorie, nom, prix (FCFA), emoji (conservé pour compatibilité), description, image]
   * Pour ajouter ou remplacer une photo : placez le fichier dans images/ (format paysage 4:3)
   * puis indiquez son chemin relatif, ex. : "images/poulet-moambe.jpg".
   * Si le champ image est vide (""), un bloc gris neutre avec le nom du plat s'affiche. */
  menu: [
    /* === ENTRÉES === */
    [
      "ent-samoussas",
      "Entrées",
      "Samoussas au bœuf épicé",
      2500,
      "",
      "Quatre triangles croustillants farcis au bœuf haché, oignons verts et piment doux, sauce tomate maison.",
      "images/samoussas.jpg"
    ],
    [
      "ent-avocat-crevettes",
      "Entrées",
      "Avocat aux crevettes du fleuve",
      3500,
      "",
      "Demi-avocat fondant garni de crevettes sautées au citron vert, coriandre fraîche et vinaigrette relevée.",
      "images/avocat-crevettes.jpg"
    ],
    [
      "ent-mikate-sales",
      "Entrées",
      "Beignets de haricots (Mikate salés)",
      2000,
      "",
      "Six beignets dorés à la farine de haricots blancs et piment vert, croustillants et moelleux.",
      "images/mikate-sales.jpg"
    ],
    [
      "ent-gesiers",
      "Entrées",
      "Brochettes de gésiers braisés",
      3000,
      "",
      "Gésiers de volaille marinés au gingembre et poivre blanc, saisis sur braise avec oignons caramélisés.",
      "images/brochettes-gesiers.jpg"
    ],

    /* === PLATS === */
    [
      "pla-moambe",
      "Plats",
      "Poulet Moambé traditionnel",
      7500,
      "",
      "Poulet fermier mijoté lentement dans une sauce onctueuse aux noix de palme, ail et laurier.",
      "images/poulet-moambe.jpg"
    ],
    [
      "pla-sakasaka",
      "Plats",
      "Saka-Saka au poisson fumé",
      6500,
      "",
      "Feuilles de manioc pilées mijotées avec aubergines locales, huile de palme pure et poisson fumé.",
      "images/sakasaka.jpg"
    ],
    [
      "pla-liboke-ngolo",
      "Plats",
      "Liboke de poisson-chat (Ngolo)",
      8500,
      "",
      "Poisson-chat frais cuit à l'étouffée en feuille de bananier avec tomates, basilic sauvage et oignons.",
      "images/liboke-ngolo.jpg"
    ],
    [
      "pla-liboke-capitaine",
      "Plats",
      "Liboke de capitaine aux épices",
      9500,
      "",
      "Filet de capitaine du fleuve parfumé à la citronnelle et poireaux, cuit doucement en papillote.",
      "images/liboke-capitaine.jpg"
    ],
    [
      "pla-ntaba-mijotee",
      "Plats",
      "Ntaba (chèvre) mijotée à la tomate",
      9000,
      "",
      "Viande de chèvre tendre longuement mijotée aux tomates fraîches, ciboulette et épices maison.",
      "images/ntaba-mijotee.jpg"
    ],
    [
      "pla-madesu",
      "Plats",
      "Madesu ya mbisi (Haricots & poisson)",
      6000,
      "",
      "Haricots blancs fondants mijotés en sauce tomate parfumée, accompagnés de poisson fumé effiloché.",
      "images/madesu.jpg"
    ],

    /* === GRILLADES === */
    [
      "gri-tilapia",
      "Grillades",
      "Tilapia entier braisé du fleuve",
      8500,
      "",
      "Tilapia frais incisé, badigeonné de marinade aux épices et grillé sur braises vives, oignons confits.",
      "images/tilapia-braise.jpg"
    ],
    [
      "gri-poulet-braise",
      "Grillades",
      "Demi-poulet braisé façon Gusto",
      7000,
      "",
      "Mariné 12 heures au gingembre, ail, moutarde et herbes fraîches, grillé au charbon de bois.",
      "images/poulet-braise.jpg"
    ],
    [
      "gri-brochettes-boeuf",
      "Grillades",
      "Brochettes de bœuf marinées (x3)",
      6500,
      "",
      "Trois brochettes de filet de bœuf tendre, poivrons croquants et oignons rouges saisis au feu de bois.",
      "images/brochettes-boeuf.jpg"
    ],
    [
      "gri-cotes-porc",
      "Grillades",
      "Côtelettes de porc braisées",
      7500,
      "",
      "Côtes de porc caramélisées à la sauce tomate fumée, miel sauvage et poivre noir concassé.",
      "images/cotes-porc.jpg"
    ],
    [
      "gri-assiette-royale",
      "Grillades",
      "Assiette Royale Grillades (2 pers.)",
      12000,
      "",
      "Grand plateau à partager : demi-poulet braisé, deux brochettes de bœuf, deux côtelettes et sauce piment.",
      "images/assiette-royale.jpg"
    ],

    /* === ACCOMPAGNEMENTS === */
    [
      "acc-chikwangue",
      "Accompagnements",
      "Chikwangue fraîche",
      1500,
      "",
      "Pâte de manioc traditionnelle préparée avec soin et cuite dans sa feuille, idéale avec tout plat.",
      "images/chikwangue.jpg"
    ],
    [
      "acc-plantain",
      "Accompagnements",
      "Bananes plantain frites (Makemba)",
      2000,
      "",
      "Rondelles de bananes plantain mûres frites à point, dorées et fondantes.",
      "images/bananes-plantain.jpg"
    ],
    [
      "acc-fufu",
      "Accompagnements",
      "Fufu de manioc onctueux",
      1500,
      "",
      "Boule de fufu lisse et chaude préparée à la minute pour accompagner sauces et bouillons.",
      "images/fufu.jpg"
    ],
    [
      "acc-riz-gingembre",
      "Accompagnements",
      "Riz parfumé au gingembre",
      2000,
      "",
      "Riz long grain cuit dans un bouillon léger au gingembre frais et oignons doux.",
      "images/riz-gingembre.jpg"
    ],

    /* === BOISSONS === */
    [
      "boi-gingembre",
      "Boissons",
      "Jus de gingembre frais (Tangawisi)",
      1500,
      "",
      "Gingembre pressé maison relevé de citron vert et d'ananas naturel, servi bien glacé (50 cl).",
      "images/jus-gingembre.jpg"
    ],
    [
      "boi-bissap",
      "Boissons",
      "Jus de bissap glacé",
      1500,
      "",
      "Infusion rubis de fleurs d'hibiscus, menthe fraîche et sucre de canne roux (50 cl).",
      "images/jus-bissap.jpg"
    ],
    [
      "boi-corossol",
      "Boissons",
      "Nectar de corossol naturel",
      2000,
      "",
      "Purée de corossol frais allongée à l'eau minérale fraîche, sans conservateur (50 cl).",
      "images/nectar-corossol.jpg"
    ],

    /* === DESSERTS === */
    [
      "des-mikate-miel",
      "Desserts",
      "Beignets Mikate sucrés au miel",
      2000,
      "",
      "Cinq beignets tièdes saupoudrés de sucre vanillé et nappés de miel naturel du Congo.",
      "images/mikate-miel.jpg"
    ],
    [
      "des-salade-mangue",
      "Desserts",
      "Salade de mangue & papaye fraîche",
      2500,
      "",
      "Dés de mangue juteuse, papaye rouge et ananas frais parfumés au zeste de citron vert.",
      "images/salade-mangue.jpg"
    ]
  ]
};
