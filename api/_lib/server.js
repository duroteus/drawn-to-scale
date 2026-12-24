import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { attachDatabasePool } from "@vercel/functions";
import pg from "pg";
// src/game/levels.ts
/** As entrevistas: casos clássicos de entrevista de projeto de sistemas. */
var CASE_IDS = [
	"encurtador",
	"notificacoes",
	"video",
	"loja",
	"feed"
];
/** Peça que já vem na prancha. `tag` é a letra do nome: p('server', 2, …, 'B') → "Servidor B". */
function p(kind, n, x, y, tag = "", size = 1) {
	return {
		id: `${kind}-${n}`,
		kind,
		tag,
		x,
		y,
		fixed: true,
		...size > 1 ? { size } : {}
	};
}
/** Servidor que já vem na prancha numa máquina comprada: não dá pra trocar nem remover. */
function owned(n, x, y, tag, machine) {
	return {
		...p("server", n, x, y, tag),
		machine,
		locked: true
	};
}
function w(from, to) {
	return {
		id: `${from}>${to}`,
		from,
		to
	};
}
function design(nodes, wires) {
	return {
		nodes,
		wires: wires.map(([a, b]) => w(a, b))
	};
}
var USERS$1 = "client-1";
/** Poucos itens concentram quase todos os acessos ao cardápio. */
var MENU = {
	count: 40,
	skew: 1.15
};
/** As consultas do aeroporto são sempre dos mesmos poucos voos. */
var FLIGHTS = {
	count: 6,
	skew: .8
};
/** São sempre as mesmas dez fotos. */
var PHOTOS = {
	count: 10,
	skew: .6
};
/** O robô varre o cardápio inteiro, item por item: quase nada do que ele pede está no cache. */
var WHOLE_MENU = {
	count: 400,
	skew: 0
};
var LEVELS = [
	{
		id: "no-ar",
		number: 1,
		kind: "project",
		tier: "tutorial",
		seed: 11,
		duration: 15,
		drain: 7,
		traffic: { [USERS$1]: [{
			kind: "read",
			rate: [[0, 2]],
			keys: MENU
		}] },
		events: [],
		phases: [{
			from: 0,
			to: 15,
			tone: "calm"
		}],
		requirements: [{
			type: "success",
			min: .99
		}],
		inventory: {
			server: 1,
			db: 1
		},
		preset: design([p("client", 1, 40, 300)], [])
	},
	{
		id: "maquina-maior",
		number: 2,
		kind: "project",
		tier: "tutorial",
		seed: 17,
		duration: 24,
		drain: 7,
		traffic: { [USERS$1]: [{
			kind: "read",
			rate: [
				[0, 2],
				[4, 2],
				[9, 6],
				[24, 6]
			],
			keys: MENU
		}] },
		events: [],
		phases: [{
			from: 0,
			to: 4,
			tone: "calm"
		}, {
			from: 4,
			to: 24,
			tone: "peak"
		}],
		requirements: [{
			type: "success",
			min: .97
		}, {
			type: "budget",
			max: 560
		}],
		inventory: {
			lb: 1,
			server: 2
		},
		resize: true,
		preset: design([
			p("client", 1, 40, 300),
			p("server", 1, 480, 300, "A"),
			p("db", 1, 920, 300)
		], [[USERS$1, "server-1"], ["server-1", "db-1"]])
	},
	{
		id: "saiu-no-jornal",
		number: 3,
		kind: "project",
		tier: "junior",
		seed: 23,
		duration: 26,
		drain: 7,
		traffic: { [USERS$1]: [{
			kind: "read",
			rate: [
				[0, 3],
				[5, 3],
				[11, 12],
				[26, 12]
			],
			keys: MENU
		}] },
		events: [],
		phases: [{
			from: 0,
			to: 5,
			tone: "calm"
		}, {
			from: 5,
			to: 26,
			tone: "peak"
		}],
		requirements: [{
			type: "success",
			min: .97
		}, {
			type: "budget",
			max: 900
		}],
		inventory: {
			server: 3,
			lb: 1
		},
		resize: true,
		preset: design([
			p("client", 1, 40, 300),
			p("server", 1, 480, 300, "A"),
			p("db", 1, 920, 300)
		], [[USERS$1, "server-1"], ["server-1", "db-1"]])
	},
	{
		id: "pane-as-seis",
		number: 4,
		kind: "project",
		tier: "junior",
		seed: 37,
		duration: 26,
		drain: 7,
		traffic: { [USERS$1]: [{
			kind: "read",
			rate: [[0, 6]],
			keys: MENU
		}] },
		events: [{
			at: 10,
			type: "crash",
			target: {
				kind: "server",
				pick: "busiest"
			}
		}],
		phases: [{
			from: 0,
			to: 10,
			tone: "calm"
		}, {
			from: 10,
			to: 26,
			tone: "chaos"
		}],
		requirements: [{
			type: "success",
			min: .94
		}, {
			type: "budget",
			max: 560
		}],
		inventory: { server: 2 },
		resize: true,
		preset: design([
			p("client", 1, 40, 300),
			p("lb", 1, 260, 300),
			p("server", 1, 480, 220, "A", 2),
			p("server", 2, 480, 380, "B"),
			p("db", 1, 920, 300)
		], [
			[USERS$1, "lb-1"],
			["lb-1", "server-1"],
			["lb-1", "server-2"],
			["server-1", "db-1"],
			["server-2", "db-1"]
		])
	},
	{
		id: "cardapio",
		number: 5,
		kind: "project",
		tier: "pleno",
		seed: 41,
		duration: 28,
		drain: 7,
		traffic: { [USERS$1]: [{
			kind: "read",
			rate: [
				[0, 4],
				[4, 4],
				[12, 14],
				[28, 14]
			],
			keys: MENU
		}] },
		events: [],
		phases: [{
			from: 0,
			to: 4,
			tone: "calm"
		}, {
			from: 4,
			to: 28,
			tone: "peak"
		}],
		requirements: [
			{
				type: "success",
				min: .97
			},
			{
				type: "p95",
				max: 2500
			},
			{
				type: "budget",
				max: 700
			}
		],
		inventory: {
			lb: 1,
			server: 5,
			db: 1,
			cache: 1
		},
		resize: true,
		preset: design([p("client", 1, 40, 300)], [])
	},
	{
		id: "nota-fiscal",
		number: 6,
		kind: "project",
		tier: "pleno",
		seed: 53,
		duration: 26,
		drain: 7,
		traffic: { [USERS$1]: [{
			kind: "read",
			rate: [[0, 4]],
			keys: MENU
		}, {
			kind: "job",
			rate: [
				[0, 0],
				[6, 0],
				[6, 2.5],
				[14, 2.5],
				[14, 0]
			]
		}] },
		events: [],
		phases: [
			{
				from: 0,
				to: 6,
				tone: "calm"
			},
			{
				from: 6,
				to: 14,
				tone: "peak"
			},
			{
				from: 14,
				to: 26,
				tone: "calm"
			}
		],
		requirements: [
			{
				type: "success",
				min: .97
			},
			{
				type: "jobs",
				min: 1
			},
			{
				type: "p95",
				max: 2500,
				kinds: ["read"]
			},
			{
				type: "budget",
				max: 660
			}
		],
		inventory: {
			lb: 1,
			server: 5,
			db: 1,
			cache: 1,
			queue: 1,
			worker: 3
		},
		resize: true,
		preset: design([p("client", 1, 40, 300)], [])
	},
	{
		id: "foto-de-pao",
		number: 7,
		kind: "project",
		tier: "pleno",
		seed: 67,
		duration: 26,
		drain: 7,
		traffic: { [USERS$1]: [{
			kind: "read",
			rate: [[0, 4]],
			keys: MENU
		}, {
			kind: "static",
			rate: [
				[0, 4],
				[4, 4],
				[10, 12],
				[26, 12]
			],
			keys: PHOTOS
		}] },
		events: [],
		phases: [{
			from: 0,
			to: 4,
			tone: "calm"
		}, {
			from: 4,
			to: 26,
			tone: "peak"
		}],
		requirements: [{
			type: "success",
			min: .97
		}, {
			type: "budget",
			max: 500
		}],
		inventory: {
			cdn: 1,
			lb: 1,
			server: 5,
			db: 1,
			cache: 1,
			queue: 1,
			worker: 3
		},
		resize: true,
		preset: design([p("client", 1, 40, 300)], [])
	},
	{
		id: "banco-tropecou",
		number: 8,
		kind: "project",
		tier: "senior",
		seed: 71,
		duration: 28,
		drain: 7,
		traffic: { [USERS$1]: [{
			kind: "read",
			rate: [
				[0, 5],
				[4, 5],
				[9, 12],
				[28, 12]
			],
			keys: MENU
		}, {
			kind: "write",
			rate: [
				[0, 1.5],
				[4, 1.5],
				[9, 2.5],
				[28, 2.5]
			]
		}] },
		events: [{
			at: 14,
			type: "crash",
			target: {
				kind: "db",
				pick: "first"
			}
		}],
		phases: [
			{
				from: 0,
				to: 4,
				tone: "calm"
			},
			{
				from: 4,
				to: 14,
				tone: "peak"
			},
			{
				from: 14,
				to: 28,
				tone: "chaos"
			}
		],
		requirements: [{
			type: "success",
			min: .93
		}, {
			type: "budget",
			max: 800
		}],
		inventory: {
			lb: 1,
			server: 4,
			cache: 1,
			db: 1,
			replica: 1
		},
		resize: true,
		preset: design([p("client", 1, 40, 300)], [])
	},
	{
		kind: "project",
		id: "robo-na-porta",
		tier: "senior",
		number: 9,
		seed: 173,
		duration: 26,
		drain: 7,
		traffic: { [USERS$1]: [
			{
				kind: "read",
				rate: [
					[0, 5],
					[4, 5],
					[9, 10],
					[26, 10]
				],
				keys: MENU
			},
			{
				kind: "write",
				rate: [[0, 1]]
			},
			{
				kind: "read",
				rate: [
					[0, 0],
					[8, 0],
					[9, 14],
					[26, 14]
				],
				keys: WHOLE_MENU,
				bot: true
			}
		] },
		events: [],
		phases: [
			{
				from: 0,
				to: 4,
				tone: "calm"
			},
			{
				from: 4,
				to: 8,
				tone: "peak"
			},
			{
				from: 8,
				to: 26,
				tone: "chaos"
			}
		],
		requirements: [{
			type: "success",
			min: .96
		}, {
			type: "budget",
			max: 700
		}],
		inventory: {
			limiter: 1,
			lb: 1,
			server: 4,
			cache: 1,
			cdn: 1,
			db: 1,
			replica: 1
		},
		resize: true,
		preset: design([p("client", 1, 40, 300)], [])
	},
	{
		kind: "project",
		id: "parceiro-travou",
		tier: "senior",
		number: 10,
		seed: 179,
		duration: 26,
		drain: 7,
		traffic: { [USERS$1]: [{
			kind: "read",
			rate: [
				[0, 4],
				[4, 4],
				[9, 9],
				[26, 9]
			],
			keys: MENU
		}, {
			kind: "write",
			rate: [[0, 2]]
		}] },
		events: [{
			at: 10,
			type: "slow",
			target: { id: "partner-1" },
			recoverAfter: 6
		}],
		phases: [
			{
				from: 0,
				to: 4,
				tone: "calm"
			},
			{
				from: 4,
				to: 10,
				tone: "peak"
			},
			{
				from: 10,
				to: 16,
				tone: "chaos"
			},
			{
				from: 16,
				to: 26,
				tone: "peak"
			}
		],
		requirements: [
			{
				type: "success",
				min: .99,
				kinds: ["read"]
			},
			{
				type: "success",
				min: .6,
				kinds: ["write"]
			},
			{
				type: "budget",
				max: 750
			}
		],
		inventory: {
			breaker: 1,
			lb: 1,
			server: 4,
			cache: 1,
			db: 1
		},
		resize: true,
		preset: design([p("client", 1, 40, 300), p("partner", 1, 920, 100)], [])
	},
	{
		id: "dia-das-maes",
		number: 11,
		kind: "project",
		tier: "senior",
		seed: 89,
		duration: 32,
		drain: 7,
		traffic: { [USERS$1]: [
			{
				kind: "read",
				rate: [
					[0, 3],
					[6, 3],
					[14, 12],
					[32, 12]
				],
				keys: MENU
			},
			{
				kind: "static",
				rate: [
					[0, 3],
					[6, 3],
					[14, 10],
					[32, 10]
				],
				keys: PHOTOS
			},
			{
				kind: "write",
				rate: [
					[0, .5],
					[6, .5],
					[14, 1.5],
					[32, 1.5]
				]
			},
			{
				kind: "job",
				rate: [
					[0, 0],
					[8, 0],
					[8, 2],
					[18, 2],
					[18, 0]
				]
			}
		] },
		events: [{
			at: 18,
			type: "crash",
			target: {
				kind: "server",
				pick: "busiest"
			}
		}],
		phases: [
			{
				from: 0,
				to: 6,
				tone: "calm"
			},
			{
				from: 6,
				to: 18,
				tone: "peak"
			},
			{
				from: 18,
				to: 32,
				tone: "chaos"
			}
		],
		requirements: [
			{
				type: "success",
				min: .97
			},
			{
				type: "jobs",
				min: 1
			},
			{
				type: "budget",
				max: 960
			}
		],
		inventory: {
			lb: 1,
			server: 3,
			cache: 1,
			cdn: 1,
			queue: 1,
			worker: 3
		},
		resize: true,
		preset: design([
			p("client", 1, 40, 300),
			p("server", 1, 480, 300, "A"),
			p("db", 1, 920, 260)
		], [[USERS$1, "server-1"], ["server-1", "db-1"]])
	}
];
/**
* O que toda etapa de entrevista tem: a folha começa só com os usuários, toda peça está
* liberada (como num quadro branco) e as máquinas mudam de tamanho. Quem limita é o orçamento.
*/
var INTERVIEW = {
	preset: design([p("client", 1, 40, 300)], []),
	inventory: {
		cdn: 1,
		lb: 1,
		server: 6,
		cache: 1,
		db: 1,
		replica: 1,
		queue: 1,
		worker: 3
	},
	resize: true
};
/** Links encurtados: muitos links, e poucos concentram quase todos os acessos. */
var LINKS = {
	count: 300,
	skew: 1.05
};
/** O link (ou o vídeo) que viralizou: um só, aberto por todo mundo. */
var VIRAL = {
	count: 1,
	skew: 0
};
/** Notificações: a campanha vai até o worker de sobra, então o estoque tem um worker a mais. */
var NOTIFIER = {
	...INTERVIEW,
	inventory: {
		...INTERVIEW.inventory,
		worker: 4
	}
};
/** A caixa de avisos de cada pessoa: muita gente, e cada um olha a sua. */
var INBOXES = {
	count: 200,
	skew: .9
};
/** Os avisos de sempre, e aos 6 s a campanha: 5 por segundo durante 5 segundos. */
var CAMPAIGN = [
	[0, 1.2],
	[6, 1.2],
	[6, 5],
	[11, 5],
	[11, 1.2],
	[24, 1.2]
];
/** O catálogo de vídeos: uns poucos concentram boa parte das visualizações. */
var VIDEOS = {
	count: 60,
	skew: 1
};
/** Os envios de sempre, e aos 12 s uma onda: 4 por segundo durante 4 segundos. */
var UPLOADS = [
	[0, .3],
	[12, .3],
	[12, 4],
	[16, 4],
	[16, .3],
	[24, .3]
];
/**
* A loja é o caso grande: a última etapa só fecha com todos os tipos de peça na folha. Ela
* começa com os usuários e o serviço de pagamento, que é de fora (com ele na folha, toda
* compra depende dele, em todas as etapas). As máquinas não mudam de tamanho: o que se treina
* aqui é o papel de cada peça, e com seis servidores no estoque não sobra capacidade pra
* trocar uma peça por máquina a mais.
*/
var STORE = {
	preset: design([p("client", 1, 40, 240), p("partner", 1, 960, 20)], []),
	inventory: {
		cdn: 1,
		limiter: 1,
		lb: 1,
		server: 6,
		cache: 1,
		db: 1,
		replica: 1,
		queue: 1,
		worker: 4,
		breaker: 1
	},
	resize: false
};
/** As páginas de produto: os poucos produtos da promoção concentram quase todos os acessos. */
var PRODUCTS = {
	count: 30,
	skew: 1.2
};
/** As buscas: cada pessoa procura uma coisa, e quase nenhuma se repete. O cache não ajuda. */
var SEARCHES = {
	count: 400,
	skew: 0
};
/** As fotos dos produtos. */
var SHOTS = {
	count: 50,
	skew: 1
};
/** A promoção: o movimento sobe dos 6 aos 10 s e fica lá até o fim. */
var sale = (before, during) => [
	[0, before],
	[6, before],
	[10, during],
	[28, during]
];
/** As notas fiscais de todas as vendas (as do site e as das lojas), e aos 11 s o lote que estava parado, durante 4 segundos. */
var invoices = (steady, batch) => [
	[0, steady],
	[11, steady],
	[11, batch],
	[15, batch],
	[15, steady],
	[28, steady]
];
/**
* O feed de uma rede social. Cada pessoa lê a própria linha do tempo, então quase nenhuma
* leitura se repete: quem divide esse peso é a réplica, e não o cache. As máquinas não mudam
* de tamanho, pelo mesmo motivo da loja: o que se treina é o papel de cada peça.
*/
var FEED = {
	preset: design([p("client", 1, 40, 300)], []),
	inventory: {
		lb: 1,
		server: 6,
		cache: 1,
		db: 1,
		replica: 2,
		queue: 1,
		worker: 4
	},
	resize: false
};
/** A linha do tempo de cada pessoa: cada uma é diferente da outra. O cache não ajuda. */
var TIMELINES = {
	count: 400,
	skew: 0
};
/** A rede enche dos 4 aos 8 s e fica cheia até o fim. */
var crowd = (before, during) => [
	[0, before],
	[4, before],
	[8, during],
	[26, during]
];
/** A postagem famosa sai aos 8 s, e em 3 segundos todo mundo está abrindo a mesma. */
var FAMOUS = [
	[0, 0],
	[8, 0],
	[11, 5],
	[26, 5]
];
/** As entregas de sempre, e aos 10 s as da postagem famosa: 4 por segundo durante 4 segundos. */
var deliveries = (steady) => [
	[0, steady],
	[10, steady],
	[10, 4],
	[14, 4],
	[14, steady],
	[26, steady]
];
var CASES = {
	encurtador: [
		{
			...INTERVIEW,
			kind: "case",
			case: "encurtador",
			id: "encurtador-1",
			number: 1,
			seed: 101,
			duration: 24,
			drain: 7,
			traffic: { [USERS$1]: [{
				kind: "read",
				rate: [
					[0, 2],
					[4, 2],
					[9, 6],
					[24, 6]
				],
				keys: LINKS
			}, {
				kind: "write",
				rate: [
					[0, .2],
					[4, .2],
					[9, .6],
					[24, .6]
				]
			}] },
			events: [],
			phases: [{
				from: 0,
				to: 4,
				tone: "calm"
			}, {
				from: 4,
				to: 24,
				tone: "peak"
			}],
			requirements: [{
				type: "success",
				min: .99
			}, {
				type: "budget",
				max: 560
			}]
		},
		{
			...INTERVIEW,
			kind: "case",
			case: "encurtador",
			id: "encurtador-2",
			number: 2,
			seed: 103,
			duration: 26,
			drain: 7,
			traffic: { [USERS$1]: [
				{
					kind: "read",
					rate: [[0, 6]],
					keys: LINKS
				},
				{
					kind: "write",
					rate: [[0, .6]]
				},
				{
					kind: "read",
					rate: [
						[0, 0],
						[6, 0],
						[11, 7],
						[26, 7]
					],
					keys: VIRAL
				}
			] },
			events: [],
			phases: [{
				from: 0,
				to: 6,
				tone: "calm"
			}, {
				from: 6,
				to: 26,
				tone: "peak"
			}],
			requirements: [{
				type: "success",
				min: .99
			}, {
				type: "budget",
				max: 640
			}]
		},
		{
			...INTERVIEW,
			kind: "case",
			case: "encurtador",
			id: "encurtador-3",
			number: 3,
			seed: 107,
			duration: 26,
			drain: 7,
			traffic: { [USERS$1]: [{
				kind: "read",
				rate: [[0, 6]],
				keys: LINKS
			}, {
				kind: "write",
				rate: [[0, .6]]
			}] },
			events: [{
				at: 10,
				type: "crash",
				target: { id: "db-1" }
			}],
			phases: [{
				from: 0,
				to: 10,
				tone: "calm"
			}, {
				from: 10,
				to: 26,
				tone: "chaos"
			}],
			requirements: [
				{
					type: "success",
					min: .95,
					kinds: ["read"]
				},
				{
					type: "success",
					min: .75,
					kinds: ["write"]
				},
				{
					type: "budget",
					max: 800
				}
			]
		}
	],
	notificacoes: [
		{
			...NOTIFIER,
			kind: "case",
			case: "notificacoes",
			id: "notificacoes-1",
			number: 1,
			seed: 131,
			duration: 24,
			drain: 10,
			traffic: { [USERS$1]: [{
				kind: "read",
				rate: [
					[0, 2],
					[4, 2],
					[9, 4],
					[24, 4]
				],
				keys: INBOXES
			}, {
				kind: "job",
				rate: [
					[0, .4],
					[4, .4],
					[9, 1.2],
					[24, 1.2]
				]
			}] },
			events: [],
			phases: [{
				from: 0,
				to: 4,
				tone: "calm"
			}, {
				from: 4,
				to: 24,
				tone: "peak"
			}],
			requirements: [
				{
					type: "success",
					min: .99
				},
				{
					type: "jobs",
					min: .95
				},
				{
					type: "p95",
					max: 2500,
					kinds: ["read"]
				},
				{
					type: "budget",
					max: 630
				}
			]
		},
		{
			...NOTIFIER,
			kind: "case",
			case: "notificacoes",
			id: "notificacoes-2",
			number: 2,
			seed: 137,
			duration: 24,
			drain: 10,
			traffic: { [USERS$1]: [{
				kind: "read",
				rate: [[0, 4]],
				keys: INBOXES
			}, {
				kind: "job",
				rate: CAMPAIGN
			}] },
			events: [],
			phases: [
				{
					from: 0,
					to: 6,
					tone: "calm"
				},
				{
					from: 6,
					to: 11,
					tone: "peak"
				},
				{
					from: 11,
					to: 24,
					tone: "calm"
				}
			],
			requirements: [
				{
					type: "success",
					min: .99
				},
				{
					type: "jobs",
					min: .95
				},
				{
					type: "p95",
					max: 2500,
					kinds: ["read"]
				},
				{
					type: "budget",
					max: 850
				}
			]
		},
		{
			...NOTIFIER,
			kind: "case",
			case: "notificacoes",
			id: "notificacoes-3",
			number: 3,
			seed: 139,
			duration: 24,
			drain: 10,
			traffic: { [USERS$1]: [{
				kind: "read",
				rate: [[0, 4]],
				keys: INBOXES
			}, {
				kind: "job",
				rate: CAMPAIGN
			}] },
			events: [{
				at: 9,
				type: "crash",
				target: {
					kind: "worker",
					pick: "busiest"
				}
			}],
			phases: [
				{
					from: 0,
					to: 6,
					tone: "calm"
				},
				{
					from: 6,
					to: 9,
					tone: "peak"
				},
				{
					from: 9,
					to: 24,
					tone: "chaos"
				}
			],
			requirements: [
				{
					type: "success",
					min: .99
				},
				{
					type: "jobs",
					min: .95
				},
				{
					type: "p95",
					max: 2500,
					kinds: ["read"]
				},
				{
					type: "budget",
					max: 950
				}
			]
		}
	],
	video: [
		{
			...INTERVIEW,
			kind: "case",
			case: "video",
			id: "video-1",
			number: 1,
			seed: 151,
			duration: 24,
			drain: 10,
			traffic: { [USERS$1]: [
				{
					kind: "static",
					rate: [
						[0, 4],
						[4, 4],
						[9, 9],
						[24, 9]
					],
					keys: VIDEOS
				},
				{
					kind: "read",
					rate: [
						[0, 1.5],
						[4, 1.5],
						[9, 3],
						[24, 3]
					],
					keys: VIDEOS
				},
				{
					kind: "job",
					rate: UPLOADS
				}
			] },
			events: [],
			phases: [
				{
					from: 0,
					to: 4,
					tone: "calm"
				},
				{
					from: 4,
					to: 12,
					tone: "peak"
				},
				{
					from: 12,
					to: 16,
					tone: "chaos"
				},
				{
					from: 16,
					to: 24,
					tone: "peak"
				}
			],
			requirements: [
				{
					type: "success",
					min: .99
				},
				{
					type: "jobs",
					min: .95
				},
				{
					type: "budget",
					max: 690
				}
			]
		},
		{
			...INTERVIEW,
			kind: "case",
			case: "video",
			id: "video-2",
			number: 2,
			seed: 157,
			duration: 24,
			drain: 10,
			traffic: { [USERS$1]: [
				{
					kind: "static",
					rate: [[0, 9]],
					keys: VIDEOS
				},
				{
					kind: "read",
					rate: [[0, 3]],
					keys: VIDEOS
				},
				{
					kind: "job",
					rate: UPLOADS
				},
				{
					kind: "static",
					rate: [
						[0, 0],
						[6, 0],
						[10, 8],
						[24, 8]
					],
					keys: VIRAL
				},
				{
					kind: "read",
					rate: [
						[0, 0],
						[6, 0],
						[10, 5],
						[24, 5]
					],
					keys: VIRAL
				}
			] },
			events: [],
			phases: [{
				from: 0,
				to: 6,
				tone: "calm"
			}, {
				from: 6,
				to: 24,
				tone: "peak"
			}],
			requirements: [
				{
					type: "success",
					min: .98
				},
				{
					type: "jobs",
					min: .95
				},
				{
					type: "budget",
					max: 740
				}
			]
		},
		{
			...INTERVIEW,
			kind: "case",
			case: "video",
			id: "video-3",
			number: 3,
			seed: 163,
			duration: 24,
			drain: 10,
			traffic: { [USERS$1]: [
				{
					kind: "static",
					rate: [[0, 9]],
					keys: VIDEOS
				},
				{
					kind: "read",
					rate: [[0, 3]],
					keys: VIDEOS
				},
				{
					kind: "job",
					rate: UPLOADS
				},
				{
					kind: "static",
					rate: [[0, 8]],
					keys: VIRAL
				},
				{
					kind: "read",
					rate: [[0, 5]],
					keys: VIRAL
				}
			] },
			events: [{
				at: 10,
				type: "crash",
				target: {
					kind: "server",
					pick: "busiest"
				}
			}],
			phases: [{
				from: 0,
				to: 10,
				tone: "peak"
			}, {
				from: 10,
				to: 24,
				tone: "chaos"
			}],
			requirements: [
				{
					type: "success",
					min: .97
				},
				{
					type: "jobs",
					min: .95
				},
				{
					type: "budget",
					max: 940
				}
			]
		}
	],
	loja: [
		{
			...STORE,
			kind: "case",
			case: "loja",
			id: "loja-1",
			number: 1,
			seed: 211,
			duration: 24,
			drain: 10,
			traffic: { [USERS$1]: [
				{
					kind: "read",
					rate: [
						[0, 2],
						[6, 2],
						[10, 4],
						[24, 4]
					],
					keys: PRODUCTS
				},
				{
					kind: "static",
					rate: [
						[0, 3],
						[6, 3],
						[10, 6],
						[24, 6]
					],
					keys: SHOTS
				},
				{
					kind: "write",
					rate: [
						[0, .5],
						[6, .5],
						[10, .8],
						[24, .8]
					]
				},
				{
					kind: "read",
					rate: [
						[0, 1],
						[6, 1],
						[10, 2],
						[24, 2]
					],
					keys: SEARCHES
				}
			] },
			events: [],
			phases: [{
				from: 0,
				to: 6,
				tone: "calm"
			}, {
				from: 6,
				to: 24,
				tone: "peak"
			}],
			requirements: [
				{
					type: "success",
					min: .99
				},
				{
					type: "partner",
					min: 1
				},
				{
					type: "budget",
					max: 590
				}
			]
		},
		{
			...STORE,
			kind: "case",
			case: "loja",
			id: "loja-2",
			number: 2,
			seed: 217,
			duration: 28,
			drain: 10,
			traffic: { [USERS$1]: [
				{
					kind: "read",
					rate: sale(3, 8),
					keys: PRODUCTS
				},
				{
					kind: "static",
					rate: sale(3, 10),
					keys: SHOTS
				},
				{
					kind: "write",
					rate: sale(.5, 1)
				},
				{
					kind: "read",
					rate: sale(2, 3.5),
					keys: SEARCHES
				},
				{
					kind: "job",
					rate: invoices(.8, 3.5)
				}
			] },
			events: [],
			phases: [
				{
					from: 0,
					to: 6,
					tone: "calm"
				},
				{
					from: 6,
					to: 11,
					tone: "peak"
				},
				{
					from: 11,
					to: 15,
					tone: "chaos"
				},
				{
					from: 15,
					to: 28,
					tone: "peak"
				}
			],
			requirements: [
				{
					type: "success",
					min: .99
				},
				{
					type: "partner",
					min: 1
				},
				{
					type: "jobs",
					min: .95
				},
				{
					type: "p95",
					max: 4e3,
					kinds: ["job"]
				},
				{
					type: "budget",
					max: 1040
				}
			]
		},
		{
			...STORE,
			kind: "case",
			case: "loja",
			id: "loja-3",
			number: 3,
			seed: 223,
			duration: 28,
			drain: 10,
			traffic: { [USERS$1]: [
				{
					kind: "read",
					rate: sale(3, 10),
					keys: PRODUCTS
				},
				{
					kind: "static",
					rate: sale(3, 10),
					keys: SHOTS
				},
				{
					kind: "write",
					rate: sale(.5, 1.2)
				},
				{
					kind: "read",
					rate: sale(2, 5),
					keys: SEARCHES
				},
				{
					kind: "job",
					rate: invoices(1.2, 4)
				},
				{
					kind: "read",
					rate: [
						[0, 0],
						[7, 0],
						[8, 12],
						[28, 12]
					],
					keys: SEARCHES,
					bot: true
				}
			] },
			events: [{
				at: 13,
				type: "slow",
				target: { id: "partner-1" },
				recoverAfter: 5
			}],
			phases: [
				{
					from: 0,
					to: 8,
					tone: "calm"
				},
				{
					from: 8,
					to: 13,
					tone: "peak"
				},
				{
					from: 13,
					to: 18,
					tone: "chaos"
				},
				{
					from: 18,
					to: 28,
					tone: "peak"
				}
			],
			requirements: [
				{
					type: "success",
					min: .97,
					kinds: ["read", "static"]
				},
				{
					type: "success",
					min: .5,
					kinds: ["write"]
				},
				{
					type: "partner",
					min: 1
				},
				{
					type: "jobs",
					min: .95
				},
				{
					type: "p95",
					max: 4e3,
					kinds: ["job"]
				},
				{
					type: "budget",
					max: 1490
				}
			]
		}
	],
	feed: [
		{
			...FEED,
			kind: "case",
			case: "feed",
			id: "feed-1",
			number: 1,
			seed: 307,
			duration: 26,
			drain: 10,
			traffic: { [USERS$1]: [{
				kind: "read",
				rate: crowd(4, 8),
				keys: TIMELINES
			}, {
				kind: "write",
				rate: crowd(1, 2)
			}] },
			events: [],
			phases: [{
				from: 0,
				to: 4,
				tone: "calm"
			}, {
				from: 4,
				to: 26,
				tone: "peak"
			}],
			requirements: [{
				type: "success",
				min: .99
			}, {
				type: "budget",
				max: 800
			}]
		},
		{
			...FEED,
			kind: "case",
			case: "feed",
			id: "feed-2",
			number: 2,
			seed: 307,
			duration: 26,
			drain: 10,
			traffic: { [USERS$1]: [
				{
					kind: "read",
					rate: crowd(4, 8),
					keys: TIMELINES
				},
				{
					kind: "write",
					rate: crowd(1, 2)
				},
				{
					kind: "read",
					rate: FAMOUS,
					keys: VIRAL
				},
				{
					kind: "job",
					rate: deliveries(.5)
				}
			] },
			events: [],
			phases: [
				{
					from: 0,
					to: 8,
					tone: "calm"
				},
				{
					from: 8,
					to: 14,
					tone: "chaos"
				},
				{
					from: 14,
					to: 26,
					tone: "peak"
				}
			],
			requirements: [
				{
					type: "success",
					min: .99
				},
				{
					type: "jobs",
					min: .95
				},
				{
					type: "p95",
					max: 4e3,
					kinds: ["job"]
				},
				{
					type: "budget",
					max: 1150
				}
			]
		},
		{
			...FEED,
			kind: "case",
			case: "feed",
			id: "feed-3",
			number: 3,
			seed: 307,
			duration: 26,
			drain: 10,
			traffic: { [USERS$1]: [
				{
					kind: "read",
					rate: crowd(5, 11),
					keys: TIMELINES
				},
				{
					kind: "write",
					rate: crowd(1, 2)
				},
				{
					kind: "read",
					rate: FAMOUS,
					keys: VIRAL
				},
				{
					kind: "job",
					rate: deliveries(1)
				}
			] },
			events: [{
				at: 12,
				type: "crash",
				target: {
					kind: "db",
					pick: "first"
				}
			}],
			phases: [
				{
					from: 0,
					to: 8,
					tone: "calm"
				},
				{
					from: 8,
					to: 12,
					tone: "peak"
				},
				{
					from: 12,
					to: 26,
					tone: "chaos"
				}
			],
			requirements: [
				{
					type: "success",
					min: .95,
					kinds: ["read"]
				},
				{
					type: "success",
					min: .75,
					kinds: ["write"]
				},
				{
					type: "jobs",
					min: .95
				},
				{
					type: "p95",
					max: 4e3,
					kinds: ["job"]
				},
				{
					type: "budget",
					max: 1490
				}
			]
		}
	]
};
var ADVANCED = [
	{
		kind: "advanced",
		id: "laboratorio",
		number: 1,
		seed: 225,
		duration: 24,
		drain: 12,
		traffic: { [USERS$1]: [{
			kind: "read",
			rate: [
				[0, 3],
				[6, 3],
				[10, 6],
				[24, 6]
			]
		}, {
			kind: "job",
			rate: [
				[0, .5],
				[6, .5],
				[10, 1.5],
				[24, 1.5]
			],
			burst: 4
		}] },
		events: [],
		phases: [{
			from: 0,
			to: 6,
			tone: "calm"
		}, {
			from: 6,
			to: 24,
			tone: "peak"
		}],
		requirements: [
			{
				type: "success",
				min: .99
			},
			{
				type: "jobs",
				min: .95
			},
			{
				type: "p95",
				max: 3e3,
				kinds: ["read"]
			},
			{
				type: "budget",
				max: 1e3
			}
		],
		inventory: {
			lb: 1,
			server: 3,
			cache: 1,
			db: 1,
			queue: 1,
			worker: 3
		},
		packets: {
			read: {
				mb: .5,
				mem: 80
			},
			job: {
				mb: 4,
				mem: 600
			}
		},
		weights: {
			time: .3,
			cost: .7
		},
		preset: design([p("client", 1, 40, 300)], [])
	},
	{
		kind: "advanced",
		id: "embarque",
		number: 2,
		seed: 307,
		duration: 24,
		drain: 8,
		traffic: { [USERS$1]: [
			{
				kind: "read",
				rate: [[0, 3]],
				keys: FLIGHTS
			},
			{
				kind: "read",
				rate: [
					[0, 0],
					[8, 0],
					[9, 12],
					[20, 12],
					[24, 4]
				],
				keys: FLIGHTS,
				burst: 10
			},
			{
				kind: "write",
				rate: [[0, 1.5]]
			}
		] },
		events: [{
			at: 14,
			type: "crash",
			target: {
				kind: "server",
				pick: "each"
			}
		}],
		phases: [
			{
				from: 0,
				to: 8,
				tone: "calm"
			},
			{
				from: 8,
				to: 14,
				tone: "peak"
			},
			{
				from: 14,
				to: 24,
				tone: "chaos"
			}
		],
		requirements: [
			{
				type: "success",
				min: .95
			},
			{
				type: "p95",
				max: 3e3,
				kinds: ["read"]
			},
			{
				type: "budget",
				max: 2e3
			}
		],
		inventory: {
			lb: 1,
			server: 4,
			cache: 1,
			db: 1
		},
		packets: {
			read: {
				mb: 2,
				mem: 200
			},
			write: {
				mb: 2,
				mem: 200
			}
		},
		weights: {
			time: .7,
			cost: .3
		},
		preset: design([p("client", 1, 40, 300)], [])
	},
	{
		kind: "advanced",
		id: "matricula",
		number: 3,
		seed: 501,
		duration: 24,
		drain: 8,
		traffic: { [USERS$1]: [{
			kind: "static",
			rate: [
				[0, 6],
				[6, 6],
				[9, 15],
				[24, 15]
			]
		}, {
			kind: "write",
			rate: [
				[0, .8],
				[6, .8],
				[9, 2],
				[24, 2]
			]
		}] },
		events: [{
			at: 15,
			type: "crash",
			target: {
				kind: "server",
				pick: "each"
			}
		}],
		phases: [
			{
				from: 0,
				to: 6,
				tone: "calm"
			},
			{
				from: 6,
				to: 15,
				tone: "peak"
			},
			{
				from: 15,
				to: 24,
				tone: "chaos"
			}
		],
		requirements: [
			{
				type: "success",
				min: .95
			},
			{
				type: "p95",
				max: 2500
			},
			{
				type: "budget",
				max: 1500
			}
		],
		inventory: {
			lb: 1,
			server: 2,
			db: 1
		},
		packets: {
			static: {
				mb: 6,
				mem: 150
			},
			write: {
				mb: 1,
				mem: 100
			}
		},
		weights: {
			time: .4,
			cost: .6
		},
		preset: design([
			p("client", 1, 40, 300),
			owned(1, 480, 60, "A", "C8"),
			owned(2, 480, 240, "B", "C2"),
			owned(3, 480, 420, "C", "C2")
		], [])
	},
	{
		kind: "advanced",
		id: "ultimo-dia",
		number: 4,
		seed: 412,
		duration: 24,
		drain: 8,
		traffic: { [USERS$1]: [{
			kind: "static",
			rate: [
				[0, 4],
				[6, 4],
				[10, 8],
				[24, 8]
			]
		}, {
			kind: "job",
			rate: [
				[0, .75],
				[6, .75],
				[10, 1.5],
				[24, 1.5]
			]
		}] },
		events: [{
			at: 12,
			type: "crash",
			target: {
				kind: "server",
				pick: "each"
			}
		}],
		phases: [
			{
				from: 0,
				to: 6,
				tone: "calm"
			},
			{
				from: 6,
				to: 12,
				tone: "peak"
			},
			{
				from: 12,
				to: 24,
				tone: "chaos"
			}
		],
		requirements: [
			{
				type: "success",
				min: .95
			},
			{
				type: "p95",
				max: 1500,
				kinds: ["static"]
			},
			{
				type: "budget",
				max: 1e3
			}
		],
		inventory: {
			lb: 1,
			server: 6,
			db: 1
		},
		packets: {
			static: {
				mb: .5,
				mem: 80
			},
			job: {
				mb: 2,
				mem: 400
			}
		},
		weights: {
			time: .5,
			cost: .5
		},
		preset: design([p("client", 1, 40, 300)], [])
	},
	{
		kind: "advanced",
		id: "deploy",
		number: 5,
		seed: 618,
		duration: 24,
		drain: 8,
		traffic: { [USERS$1]: [{
			kind: "static",
			rate: [
				[0, 1.5],
				[6, 1.5],
				[10, 3],
				[24, 3]
			]
		}, {
			kind: "job",
			rate: [
				[0, 1.5],
				[6, 1.5],
				[10, 3],
				[24, 3]
			]
		}] },
		events: [{
			at: 10,
			type: "fault",
			target: {
				kind: "server",
				pick: "each"
			},
			recoverAfter: 8
		}],
		phases: [
			{
				from: 0,
				to: 6,
				tone: "calm"
			},
			{
				from: 6,
				to: 10,
				tone: "peak"
			},
			{
				from: 10,
				to: 18,
				tone: "chaos"
			},
			{
				from: 18,
				to: 24,
				tone: "peak"
			}
		],
		requirements: [
			{
				type: "success",
				min: .91
			},
			{
				type: "p95",
				max: 2e3,
				kinds: ["static"]
			},
			{
				type: "budget",
				max: 1500
			}
		],
		inventory: {
			server: 6,
			db: 1
		},
		packets: {
			static: {
				mb: .5,
				mem: 80
			},
			job: {
				mb: 2,
				mem: 400
			}
		},
		weights: {
			time: .5,
			cost: .5
		},
		preset: design([p("client", 1, 40, 300), {
			...p("lb", 1, 260, 300),
			balance: "least"
		}], [])
	},
	{
		kind: "advanced",
		id: "resultado",
		number: 6,
		seed: 820,
		duration: 24,
		drain: 10,
		traffic: { [USERS$1]: [{
			kind: "static",
			rate: [
				[0, 4],
				[4, 4],
				[6, 10],
				[24, 10]
			],
			burst: 5
		}, {
			kind: "read",
			rate: [
				[0, 2],
				[4, 2],
				[6, 5],
				[24, 5]
			]
		}] },
		events: [{
			at: 8,
			type: "slow",
			target: {
				kind: "db",
				pick: "first"
			},
			recoverAfter: 6,
			factor: 10
		}],
		phases: [
			{
				from: 0,
				to: 4,
				tone: "calm"
			},
			{
				from: 4,
				to: 8,
				tone: "peak"
			},
			{
				from: 8,
				to: 14,
				tone: "chaos"
			},
			{
				from: 14,
				to: 24,
				tone: "peak"
			}
		],
		requirements: [
			{
				type: "success",
				min: .95
			},
			{
				type: "p95",
				max: 2500,
				kinds: ["static"]
			},
			{
				type: "budget",
				max: 800
			}
		],
		inventory: {
			lb: 1,
			server: 4,
			db: 1
		},
		packets: {
			static: {
				mb: 3,
				mem: 50
			},
			read: {
				mb: 2,
				mem: 50
			}
		},
		retry: {
			answer: 3,
			tries: 4,
			pause: 3,
			patience: 20
		},
		weights: {
			time: .3,
			cost: .7
		},
		preset: design([p("client", 1, 40, 300)], [])
	},
	{
		kind: "advanced",
		id: "placar",
		number: 7,
		seed: 704,
		duration: 28,
		drain: 8,
		traffic: { [USERS$1]: [{
			kind: "read",
			rate: [
				[0, 5],
				[6, 5],
				[8, 15],
				[28, 15]
			],
			keys: {
				count: 3,
				skew: 0
			}
		}, {
			kind: "write",
			rate: [
				[0, 1],
				[6, 1],
				[8, 4],
				[28, 4]
			]
		}] },
		events: [],
		phases: [{
			from: 0,
			to: 6,
			tone: "calm"
		}, {
			from: 6,
			to: 28,
			tone: "peak"
		}],
		requirements: [
			{
				type: "success",
				min: .97
			},
			{
				type: "fresh",
				min: .8
			},
			{
				type: "p95",
				max: 4e3,
				kinds: ["read"]
			},
			{
				type: "budget",
				max: 600
			}
		],
		inventory: {
			lb: 1,
			server: 4,
			cache: 1,
			db: 1
		},
		packets: {
			read: {
				mb: 1,
				mem: 200,
				scan: 12
			},
			write: {
				mb: 1.5,
				mem: 100
			}
		},
		expires: 7,
		weights: {
			time: .45,
			cost: .55
		},
		preset: design([p("client", 1, 40, 300)], [])
	}
];
/** Toda folha que se joga: as pranchas, as etapas de entrevista e as pranchas avançadas. */
var SHEETS = [
	...LEVELS,
	...CASE_IDS.flatMap((id) => CASES[id]),
	...ADVANCED
];
function levelById(id) {
	return SHEETS.find((l) => l.id === id) ?? LEVELS[0];
}
// src/engine/pieces.ts
var base = {
	slots: 1e400,
	queue: 0,
	work: 0,
	staticMs: 0,
	jobMs: 0,
	readMs: 0,
	writeMs: 0,
	cap: 0
};
var SPECS = {
	client: {
		...base,
		kind: "client",
		cost: 0
	},
	cdn: {
		...base,
		kind: "cdn",
		cost: 50,
		work: 20,
		cap: 64
	},
	lb: {
		...base,
		kind: "lb",
		cost: 40
	},
	server: {
		...base,
		kind: "server",
		cost: 100,
		slots: 3,
		queue: 3,
		work: 150,
		staticMs: 250,
		jobMs: 2500
	},
	cache: {
		...base,
		kind: "cache",
		cost: 60,
		slots: 16,
		queue: 16,
		work: 20,
		cap: 24
	},
	db: {
		...base,
		kind: "db",
		cost: 200,
		slots: 3,
		queue: 3,
		readMs: 300,
		writeMs: 450
	},
	replica: {
		...base,
		kind: "replica",
		cost: 160,
		slots: 3,
		queue: 3,
		readMs: 300,
		writeMs: 450
	},
	queue: {
		...base,
		kind: "queue",
		cost: 30,
		cap: 80
	},
	worker: {
		...base,
		kind: "worker",
		cost: 80,
		slots: 2,
		jobMs: 2500
	},
	/** `cap`: quantos pedidos por segundo passam vindos de um mesmo endereço. */
	limiter: {
		...base,
		kind: "limiter",
		cost: 60,
		work: 20,
		cap: 2
	},
	/** `cap`: quantas falhas seguidas abrem o disjuntor. */
	breaker: {
		...base,
		kind: "breaker",
		cost: 50,
		cap: 3
	},
	/** Serviço de outra empresa: não custa nada e não dá pra mexer. `work` é o tempo normal de resposta. */
	partner: {
		...base,
		kind: "partner",
		cost: 0,
		work: 300
	}
};
/** As peças que existiam antes das do fim do sênior, na ordem de `SPECS`. */
var CLASSIC_KINDS = [
	"client",
	"cdn",
	"lb",
	"server",
	"cache",
	"db",
	"replica",
	"queue",
	"worker"
];
/** Tempos do disjuntor e do serviço de fora, em ms. Separados de `TIMING` pelo mesmo motivo. */
var RESILIENCE = {
	/** Quanto o serviço de fora demora pra responder quando está lento. */
	stall: 5e3,
	/** Quanto o disjuntor espera uma resposta antes de desistir. */
	wait: 1200,
	/** Quanto o disjuntor fica aberto antes de deixar um pedido passar pra testar. */
	open: 3e3
};
/** Tempos gerais do mundo, em ms. */
var TIMING = {
	/** Quanto o usuário espera antes de desistir. */
	patience: 6e3,
	/** Quanto os vizinhos demoram pra perceber que uma peça caiu (ou voltou). */
	detect: 1e3,
	/** Quanto a réplica demora pra assumir quando o banco principal cai. */
	failover: 2500,
	/** Espera antes de tentar de novo uma tarefa que falhou no worker. */
	retry: 600,
	/** Quantas tentativas uma tarefa tem no worker. */
	attempts: 3,
	/** Intervalo de amostragem do estado das peças. */
	sample: 100
};
/** Tempo de viagem por um fio, em ms. Depende só dos tipos das pontas, não do desenho. */
function hopMs(from, to) {
	if (to === "cdn") return 120;
	if (to === "cache" || to === "breaker") return 100;
	if (to === "partner") return 300;
	if (from === "client" || from === "cdn") return 300;
	return 200;
}
/** Quem pode chamar quem. A direção do fio sai daqui: nunca existem os dois sentidos. */
var CAN_CALL = {
	client: [
		"cdn",
		"lb",
		"server",
		"limiter"
	],
	cdn: [
		"lb",
		"server",
		"limiter"
	],
	lb: ["server"],
	server: [
		"cache",
		"db",
		"replica",
		"queue",
		"breaker",
		"partner"
	],
	cache: [],
	db: ["replica"],
	replica: [],
	queue: ["worker"],
	worker: ["db", "replica"],
	limiter: ["lb", "server"],
	breaker: ["partner"],
	partner: []
};
/** Os tamanhos, do menor pro maior. Cada degrau dobra as vagas e a sala de espera. */
var SIZES = [
	1,
	2,
	4
];
/** As peças que existem em mais de um tamanho: as máquinas que atendem com vagas. */
var SIZABLE = [
	"server",
	"db",
	"replica"
];
/**
* Custo por mês de cada tamanho, na ordem de SIZES (o primeiro é o de SPECS). Sobe mais
* rápido que as vagas: a máquina com o dobro de vagas custa mais que duas pequenas, e a
* grande custa mais que quatro. É o preço de não precisar mexer no desenho.
*/
var SIZE_COSTS = {
	server: [
		100,
		220,
		500
	],
	db: [
		200,
		440,
		1e3
	],
	replica: [
		160,
		350,
		800
	]
};
var sizeOf = (node) => node.size ?? 1;
function canResize(kind) {
	return SIZABLE.includes(kind);
}
/** Custo por mês de um tipo de peça num tamanho. */
function costAt(kind, size) {
	return SIZE_COSTS[kind]?.[SIZES.indexOf(size)] ?? SPECS[kind].cost;
}
var machine = (id, family, vcpu, gb, cost) => ({
	id,
	family,
	vcpu,
	gb,
	cost
});
var MACHINES = {
	G1: machine("G1", "general", 1, 2, 50),
	G2: machine("G2", "general", 2, 4, 100),
	G4: machine("G4", "general", 4, 8, 210),
	G8: machine("G8", "general", 8, 16, 440),
	C2: machine("C2", "compute", 2, 2, 80),
	C4: machine("C4", "compute", 4, 4, 170),
	C8: machine("C8", "compute", 8, 8, 360),
	M2: machine("M2", "memory", 2, 8, 130),
	M4: machine("M4", "memory", 4, 16, 270),
	M8: machine("M8", "memory", 8, 32, 560)
};
Object.keys(MACHINES);
/** As peças que rodam numa máquina do catálogo. CDN, balanceador e fila são serviços de preço fixo. */
var ON_MACHINE = [
	"server",
	"cache",
	"db",
	"replica",
	"worker"
];
/** Banco e réplica são serviço gerenciado: a mesma máquina custa o dobro. */
var MANAGED = {
	db: 2,
	replica: 2
};
/** Quantos MB por segundo uma vCPU dá conta, em cada função. */
var SPEED = {
	/** Servidor tratando um pedido. */
	handle: 10,
	/** Banco ou réplica numa leitura. */
	read: 8,
	/** Banco numa escrita. */
	write: 4,
	/** Tarefa pesada, no worker (ou no servidor, sem fila). */
	job: 1,
	/** Cache numa consulta. */
	lookup: 100
};
function usesMachine(kind) {
	return ON_MACHINE.includes(kind);
}
function machineOf(node) {
	return MACHINES[node.machine ?? "G1"];
}
/** Custo por mês de um tipo de peça numa máquina. */
function machineCost(kind, id) {
	return MACHINES[id].cost * (MANAGED[kind] ?? 1);
}
/** Na ordem do caminho de um pedido: os usuários, o balanceador, o cache. */
var CHOICES = {
	retry: {
		kind: "client",
		options: [
			"now",
			"never",
			"wait"
		],
		open: (level) => level.retry !== void 0
	},
	balance: {
		kind: "lb",
		options: [
			"round",
			"weighted",
			"least"
		],
		open: (level) => level.packets !== void 0
	},
	refill: {
		kind: "cache",
		options: [
			"all",
			"one",
			"stale"
		],
		open: (level) => level.expires !== void 0
	}
};
var CHOICE_IDS = Object.keys(CHOICES);
/** A escolha que uma peça deste tipo tem nesta prancha, se tiver alguma. */
function choiceIn(level, kind) {
	return CHOICE_IDS.find((id) => CHOICES[id].kind === kind && CHOICES[id].open(level));
}
/** O que está escolhido numa peça. */
function chosen(node, id) {
	return node[id] ?? CHOICES[id].options[0];
}
var balanceOf = (node) => chosen(node, "balance");
/**
* O aplicativo insiste na hora, sem pausa? É só aí que a repetição é um problema a contar pro
* jogador: com pausa ela vem em ondas que um banco com sobra esvazia, e é o que salva os pedidos.
*/
var insistsNow = (design) => design.nodes.some((n) => n.kind === "client" && chosen(n, "retry") === "now");
/** Memória de uma máquina, em MB. */
function memoryOf(m) {
	return m.gb * 1e3;
}
/** Quantos ms uma vCPU leva pra dar conta de `mb` numa função. */
function cpuMs(mb, speed) {
	return mb / speed * 1e3;
}
/** Quantos ms de núcleo um pedido ocupa num servidor ou num banco, pelo peso dele na prancha. */
function workMs(at, asked, packets) {
	const { mb = 0, scan = mb } = packets[asked] ?? {};
	if (at === "server") return cpuMs(mb, SPEED.handle);
	return asked === "read" ? cpuMs(scan, SPEED.read) : cpuMs(mb, SPEED.write);
}
/**
* Os números de uma peça: no tamanho dela (modo básico) ou na máquina dela (prancha do
* modo avançado, que traz os pesos dos pacotes).
*/
function specOf(node, packets) {
	const base = SPECS[node.kind];
	if (packets && usesMachine(node.kind)) {
		const m = machineOf(node);
		const spec = {
			...base,
			cost: machineCost(node.kind, m.id),
			slots: m.vcpu,
			queue: 1e400
		};
		if (node.kind === "cache" && packets.read) spec.cap = Math.max(1, Math.floor(memoryOf(m) / packets.read.mb));
		return spec;
	}
	const size = sizeOf(node);
	if (size === 1 || !canResize(node.kind)) return base;
	return {
		...base,
		slots: base.slots * size,
		queue: base.queue * size,
		cost: costAt(node.kind, size)
	};
}
// src/engine/design.ts
/** Tamanho lógico da folha de desenho e das peças, em unidades do desenho. */
var SHEET = {
	w: 1100,
	h: 580,
	grid: 20
};
/** A peça na folha: uma miniatura em pé com o nome embaixo. */
var PIECE = {
	w: 120,
	h: 100
};
/**
* Decide se duas peças podem ser ligadas e em que sentido. O jogador arrasta de
* qualquer uma pra outra: o sentido certo sai dos tipos das peças.
*/
function resolveWire(design, aId, bId) {
	if (aId === bId) return {
		ok: false,
		why: { code: "self" }
	};
	const a = design.nodes.find((n) => n.id === aId);
	const b = design.nodes.find((n) => n.id === bId);
	if (!a || !b) return {
		ok: false,
		why: { code: "missing" }
	};
	let from;
	let to;
	if (CAN_CALL[a.kind].includes(b.kind)) [from, to] = [a, b];
	else if (CAN_CALL[b.kind].includes(a.kind)) [from, to] = [b, a];
	else return {
		ok: false,
		why: {
			code: "pair",
			a: a.kind,
			b: b.kind
		}
	};
	if (design.wires.some((w) => w.from === from.id && w.to === to.id)) return {
		ok: false,
		why: { code: "duplicate" }
	};
	if (from.kind === "client") {
		const old = design.wires.find((w) => w.from === from.id);
		if (old) return {
			ok: true,
			from: from.id,
			to: to.id,
			replaces: old.id,
			movedFrom: old.to
		};
	}
	if (to.kind === "replica" && from.kind === "db") {
		const feeds = (w) => w.to === to.id && design.nodes.find((n) => n.id === w.from)?.kind === "db";
		if (design.wires.some(feeds)) return {
			ok: false,
			why: { code: "replica-fed" }
		};
	}
	if (to.kind === "worker" && design.wires.some((w) => w.to === to.id)) return {
		ok: false,
		why: { code: "worker-fed" }
	};
	return {
		ok: true,
		from: from.id,
		to: to.id
	};
}
var LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/**
* A marca da próxima peça de um tipo. Servidor e worker ganham letra ("Servidor B").
* As outras ficam sem marca, e ganham número só a partir da segunda ("Banco 2").
*/
function nextTag(design, kind) {
	const taken = new Set(design.nodes.filter((n) => n.kind === kind).map((n) => n.tag));
	if (kind === "server" || kind === "worker") {
		for (const l of LETTERS) if (!taken.has(l)) return l;
	}
	if (!taken.has("")) return "";
	for (let i = 2;; i++) if (!taken.has(String(i))) return String(i);
}
function nextId(design, kind) {
	const ids = new Set(design.nodes.map((n) => n.id));
	for (let i = 1;; i++) if (!ids.has(`${kind}-${i}`)) return `${kind}-${i}`;
}
function snap(v) {
	return Math.round(v / SHEET.grid) * SHEET.grid;
}
/** Mantém a peça inteira dentro da folha, alinhada à grade. */
function clampToSheet(x, y) {
	return {
		x: Math.max(0, Math.min(SHEET.w - PIECE.w, snap(x))),
		y: Math.max(0, Math.min(SHEET.h - PIECE.h, snap(y)))
	};
}
/** Quantas peças de cada tipo o jogador acrescentou (as que vieram na prancha não contam). */
function addedCount(design, kind) {
	return design.nodes.filter((n) => n.kind === kind && !n.fixed).length;
}
function canAdd(design, level, kind) {
	return addedCount(design, kind) < (level.inventory[kind] ?? 0);
}
function addPiece(design, kind, x, y) {
	const id = nextId(design, kind);
	const pos = clampToSheet(x, y);
	const node = {
		id,
		kind,
		tag: nextTag(design, kind),
		x: pos.x,
		y: pos.y
	};
	return {
		design: {
			nodes: [...design.nodes, node],
			wires: design.wires
		},
		id
	};
}
function addWire(design, aId, bId) {
	const verdict = resolveWire(design, aId, bId);
	if (!verdict.ok) return {
		design,
		verdict
	};
	const wires = design.wires.filter((w) => w.id !== verdict.replaces);
	wires.push({
		id: `${verdict.from}>${verdict.to}`,
		from: verdict.from,
		to: verdict.to
	});
	return {
		design: {
			nodes: design.nodes,
			wires
		},
		verdict
	};
}
function removeWire(design, id) {
	return {
		nodes: design.nodes,
		wires: design.wires.filter((w) => w.id !== id)
	};
}
/** A peça num tamanho. O tamanho pequeno não fica escrito: é o de toda peça nova. */
function withSize(node, size) {
	const { size: _old, ...rest } = node;
	return size === 1 ? rest : {
		...rest,
		size
	};
}
/** Troca o tamanho da máquina. Peça que não tem tamanho (ou que já está nele) fica como está. */
function resizePiece(design, id, size) {
	const node = design.nodes.find((n) => n.id === id);
	if (!node || !canResize(node.kind) || !SIZES.includes(size) || sizeOf(node) === size) return design;
	return {
		nodes: design.nodes.map((n) => n === node ? withSize(n, size) : n),
		wires: design.wires
	};
}
/** Modo avançado: troca a máquina em que a peça roda. A menor (G1) não fica escrita. */
function setMachine(design, id, machine) {
	const node = design.nodes.find((n) => n.id === id);
	if (!node || node.locked || !usesMachine(node.kind) || !Object.hasOwn(MACHINES, machine) || machineOf(node).id === machine) return design;
	const { machine: _old, ...rest } = node;
	const next = machine === "G1" ? rest : {
		...rest,
		machine
	};
	return {
		nodes: design.nodes.map((n) => n === node ? next : n),
		wires: design.wires
	};
}
/** Modo avançado: troca uma escolha da peça, como o algoritmo do balanceador. A primeira opção não fica escrita. */
function setChoice(design, id, what, value) {
	const node = design.nodes.find((n) => n.id === id);
	const { kind, options } = CHOICES[what];
	if (!node || node.kind !== kind || !options.includes(value) || chosen(node, what) === value) return design;
	const next = {
		...node,
		[what]: value
	};
	if (value === options[0]) delete next[what];
	return {
		nodes: design.nodes.map((n) => n === node ? next : n),
		wires: design.wires
	};
}
/**
* A máquina guardada de uma peça, se for válida pra ela nesta prancha. `null` quando não
* é: máquina fora do catálogo, em peça que não roda em máquina, ou em prancha do modo básico.
*/
function savedMachine(n, kind, level) {
	if (n.machine === void 0 || n.machine === "G1") return "G1";
	if (!level.packets || !usesMachine(kind) || typeof n.machine !== "string" || !Object.hasOwn(MACHINES, n.machine)) return null;
	return n.machine;
}
/**
* As escolhas guardadas de uma peça que não são as de sempre. `null` quando alguma não vale:
* opção que não existe, em peça que não tem essa escolha, ou em prancha que não deixa escolher.
*/
function savedChoices(n, kind, level) {
	const out = {};
	for (const id of CHOICE_IDS) {
		const options = CHOICES[id].options;
		if (n[id] === void 0 || n[id] === options[0]) continue;
		if (choiceIn(level, kind) !== id || !options.includes(n[id])) return null;
		Object.assign(out, { [id]: n[id] });
	}
	return out;
}
/** O tamanho guardado de uma peça, se for válido pra ela nesta prancha. `null` quando não é. */
function savedSize(n, kind, level) {
	if (n.size === void 0 || n.size === 1) return 1;
	if (!SIZES.includes(n.size) || !canResize(kind) || !level.resize) return null;
	return n.size;
}
/**
* A marca de uma peça guardada. Antes de o jogo ter mais de um idioma, a peça guardava
* o nome já escrito ("Servidor A", "Banco 2"): a marca é o que vem depois do tipo.
*/
function tagOf(n) {
	if (typeof n.tag === "string") return /^([A-Z]|\d{1,3})?$/.test(n.tag) ? n.tag : null;
	if (typeof n.name === "string") return / ([A-Z]|\d{1,3})$/.exec(n.name)?.[1] ?? "";
	return null;
}
/**
* Confere um desenho guardado no navegador contra a prancha atual. Se algo não bate
* (a prancha mudou, o dado está corrompido), volta pro desenho original da prancha.
*/
function restore(saved, level) {
	const preset = structuredClone(level.preset);
	if (!saved || typeof saved !== "object") return preset;
	const d = saved;
	if (!Array.isArray(d.nodes) || !Array.isArray(d.wires)) return preset;
	const nodes = [];
	const ids = /* @__PURE__ */ new Set();
	for (const n of d.nodes) {
		if (!n || typeof n.id !== "string" || typeof n.kind !== "string" || !Object.hasOwn(SPECS, n.kind) || ids.has(n.id)) return preset;
		if (typeof n.x !== "number" || typeof n.y !== "number") return preset;
		const tag = tagOf(n);
		const size = savedSize(n, n.kind, level);
		const machine = savedMachine(n, n.kind, level);
		const choices = savedChoices(n, n.kind, level);
		if (tag === null || size === null || machine === null || choices === null) return preset;
		ids.add(n.id);
		const original = level.preset.nodes.find((p) => p.id === n.id);
		if (n.fixed ? !original || original.kind !== n.kind : original) return preset;
		if (original?.locked && machine !== machineOf(original).id) return preset;
		const node = {
			id: n.id,
			kind: n.kind,
			tag: original ? original.tag : tag,
			...clampToSheet(n.x, n.y),
			...choices
		};
		if (size !== 1) node.size = size;
		if (machine !== "G1") node.machine = machine;
		if (original) node.fixed = true;
		if (original?.locked) node.locked = true;
		nodes.push(node);
	}
	if (level.preset.nodes.some((p) => !ids.has(p.id))) return preset;
	let clean = {
		nodes,
		wires: []
	};
	for (const kind of Object.keys(SPECS)) if (addedCount(clean, kind) > (level.inventory[kind] ?? 0)) return preset;
	for (const w of d.wires) {
		if (!w || typeof w.from !== "string" || typeof w.to !== "string" || !ids.has(w.from) || !ids.has(w.to)) return preset;
		const from = nodes.find((n) => n.id === w.from);
		const to = nodes.find((n) => n.id === w.to);
		if (!CAN_CALL[from.kind].includes(to.kind)) return preset;
		const next = addWire(clean, w.from, w.to);
		if (next.verdict.ok) clean = next.design;
	}
	return clean;
}
// src/engine/diagnose.ts
/**
* Em que fatia do tempo dos pedidos a peça chamada precisa ter estado cheia pra valer dizer
* que era ela quem segurava. Medido nas pranchas: quando é o banco que segura, fica de 76%
* pra cima; quando faltam servidores, de 45% pra baixo.
*/
var HELD = 2 / 3;
/**
* E em que fatia do intervalo todo, do primeiro destes pedidos ao último, ela precisa ter
* estado cheia. Um banco que enche e esvazia segura por instantes: aí mais vagas na peça da
* frente dão lugar pra esperar ele desocupar, e o conselho dela continua valendo. Só com o
* banco cheio quase sem folga é que mais vagas na frente não adiantam. Medido nas pranchas:
* de 97% pra cima quando só aliviar o banco resolve; de 83% pra baixo quando mais um
* servidor também resolve.
*/
var STEADY = .9;
/**
* Em cada quadro, o serviço de fora `i` estava segurando? Lento, ou lento até há pouco: uma
* chamada feita no fim da lentidão ainda prende a vaga de quem chamou pelo tempo que ela leva.
*/
function stalling(frames, i) {
	const tail = Math.ceil(RESILIENCE.stall / frames.dt);
	const held = new Uint8Array(frames.count);
	let since = -1e400;
	for (let f = 0; f < frames.count; f++) {
		if (frames.up[f * frames.n + i] === 3) since = f;
		if (f - since <= tail) held[f] = 1;
	}
	return (frame) => held[frame] === 1;
}
/**
* A peça que segurava os pedidos de `node`, se havia uma, enquanto eles esperavam ou eram
* recusados: um banco ou uma réplica que ele chama e que estava com todas as vagas ocupadas,
* ou o serviço de fora que ele chama direto e que estava lento. O serviço de fora não tem
* vagas: aceita tudo e demora, e é a demora que prende a vaga de quem chamou. Só o servidor
* chama mais de um tipo de peça: nas outras, lotar é falta de força delas mesmas.
*/
function heldBy(run, design, level, node, reqs) {
	if (level.packets || design.nodes[node].kind !== "server" || !reqs.length) return void 0;
	const { frames } = run;
	const called = design.wires.flatMap((w) => {
		if (w.from !== design.nodes[node].id) return [];
		const i = design.nodes.findIndex((n) => n.id === w.to);
		const kind = design.nodes[i].kind;
		if (kind === "partner") return [{
			i,
			holds: stalling(frames, i),
			share: 0
		}];
		if (kind !== "db" && kind !== "replica") return [];
		const { slots } = specOf(design.nodes[i], level.packets);
		const full = (frame) => frames.up[frame * frames.n + i] !== 0 && frames.busy[frame * frames.n + i] >= slots;
		return [{
			i,
			holds: full,
			share: 0
		}];
	});
	const span = (from, to) => [Math.max(0, Math.floor(from / frames.dt)), Math.min(frames.count - 1, Math.floor(to / frames.dt))];
	const held = (piece, first, last) => {
		let frames = 0;
		for (let f = first; f <= last; f++) if (piece.holds(f)) frames++;
		return frames / (last - first + 1);
	};
	for (const r of reqs) {
		const [first, last] = span(r.t0, r.t1);
		if (last < first) continue;
		for (const piece of called) piece.share += held(piece, first, last);
	}
	const most = called.reduce((best, piece) => !best || piece.share > best.share ? piece : best, null);
	if (!most || most.share < reqs.length * HELD) return void 0;
	const [first, last] = span(Math.min(...reqs.map((r) => r.t0)), Math.max(...reqs.map((r) => r.t1)));
	return held(most, first, last) >= STEADY ? most.i : void 0;
}
/**
* O que chegou na peça `piece` enquanto ela segurava os pedidos `reqs`: do primeiro deles que
* entrou ao último que saiu. Conta todo pedido do ensaio que foi até ela nesse intervalo, o
* dos robôs também: é ele que ocupa as vagas, mesmo sem contar como perda.
*
* Leitura repetida é a que pede o que outra leitura já tinha pedido antes no ensaio: um cache
* na frente teria a resposta guardada. Com o cache já ligado, quase nenhuma chega aqui, e a
* medida mostra sozinha que o que sobrou é leitura nova.
*/
function loadOf(run, piece, reqs) {
	if (!reqs.length) return void 0;
	let from = 1e400;
	let to = -1e400;
	for (const r of reqs) {
		from = Math.min(from, r.t0);
		to = Math.max(to, r.t1 < 0 ? run.end : r.t1);
	}
	const seen = /* @__PURE__ */ new Set();
	const counts = {
		bot: 0,
		repeat: 0,
		unique: 0,
		write: 0
	};
	let of = 0;
	for (const r of run.reqs) {
		const again = r.kind === "read" && seen.has(r.key);
		if (r.kind === "read") seen.add(r.key);
		if (r.where !== piece || r.t0 > to || r.t1 >= 0 && r.t1 < from) continue;
		of++;
		counts[r.bot ? "bot" : r.kind !== "read" ? "write" : again ? "repeat" : "unique"]++;
	}
	if (!of) return void 0;
	const parts = Object.keys(counts).filter((kind) => counts[kind] > 0).map((kind) => ({
		kind,
		count: counts[kind]
	}));
	return {
		of,
		parts: parts.sort((a, b) => b.count - a.count)
	};
}
/**
* O que precisa ser igual pra duas causas valerem a mesma explicação e o mesmo conselho: o
* motivo, o tipo e a máquina da peça, quem segurava, e o que mais chegava em quem segurava.
*/
function sameAs(c, design) {
	const node = design.nodes[c.node];
	const limit = c.reason === "late" ? `${c.req.max}/${c.req.kinds?.join("+") ?? ""}` : "";
	const tried = "after" in c ? `${c.after}/${c.tries}` : "";
	return [
		c.reason,
		node.kind,
		c.job,
		node.size ?? 1,
		node.machine ?? "",
		node.locked ?? false,
		c.behind ?? "",
		c.load?.parts[0].kind ?? "",
		c.spare === void 0 ? "" : "spare",
		c.waste?.kind ?? "",
		limit,
		tried
	].join("|");
}
/** As causas juntas por igualdade, na ordem em que cada grupo aparece primeiro. */
function grouped(causes, design) {
	const groups = /* @__PURE__ */ new Map();
	for (const c of causes) {
		const key = sameAs(c, design);
		const known = groups.get(key);
		if (known) {
			known.members.push(c);
			known.total += c.count;
		} else groups.set(key, {
			cause: c,
			members: [c],
			total: c.count
		});
	}
	return [...groups.values()];
}
// src/engine/rng.ts
/** Gerador pseudoaleatório com semente: o mesmo ensaio dá sempre o mesmo resultado. */
function mulberry32(seed) {
	let a = seed >>> 0;
	return () => {
		a = a + 0x6d2b79f5 >>> 0;
		let t = a;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
/**
* Sorteia itens de 0 a count-1 com popularidade desigual (Zipf):
* poucos itens concentram a maior parte dos acessos. skew 0 = todos iguais.
*/
function zipfSampler(count, skew) {
	const cum = [];
	let sum = 0;
	for (let i = 0; i < count; i++) {
		sum += 1 / Math.pow(i + 1, skew);
		cum.push(sum);
	}
	return (rng) => {
		const x = rng() * sum;
		let lo = 0;
		let hi = count - 1;
		while (lo < hi) {
			const mid = lo + hi >> 1;
			if (cum[mid] < x) lo = mid + 1;
			else hi = mid;
		}
		return lo;
	};
}
// src/engine/simulate.ts
var OK = { ok: true };
var noop = () => {};
/** O diário avisa que as repetições tomaram conta do banco quando elas são `again` dos últimos `of` pedidos. */
var FLOOD = {
	again: 10,
	of: 20
};
/** Agenda de eventos: fila de prioridade por tempo; empates saem na ordem em que entraram. */
var Agenda = class {
	now = 0;
	heap = [];
	seq = 0;
	at(t, fn) {
		const ev = {
			t: t < this.now ? this.now : t,
			seq: this.seq++,
			fn
		};
		const h = this.heap;
		let i = h.length;
		h.push(ev);
		while (i > 0) {
			const p = i - 1 >> 1;
			if (before(h[p], ev)) break;
			h[i] = h[p];
			i = p;
		}
		h[i] = ev;
	}
	after(ms, fn) {
		this.at(this.now + ms, fn);
	}
	run(until) {
		const h = this.heap;
		while (h.length && h[0].t <= until) {
			const top = h[0];
			const last = h.pop();
			if (h.length) {
				let i = 0;
				for (;;) {
					let c = 2 * i + 1;
					if (c >= h.length) break;
					if (c + 1 < h.length && before(h[c + 1], h[c])) c++;
					if (before(last, h[c])) break;
					h[i] = h[c];
					i = c;
				}
				h[i] = last;
			}
			this.now = top.t;
			top.fn();
		}
		this.now = until;
	}
};
function before(a, b) {
	return a.t < b.t || a.t === b.t && a.seq < b.seq;
}
function rateAt(points, s) {
	if (!points.length) return 0;
	if (s <= points[0][0]) return points[0][1];
	for (let i = 1; i < points.length; i++) {
		const [t1, r1] = points[i];
		if (s <= t1) {
			const [t0, r0] = points[i - 1];
			return t1 === t0 ? r1 : r0 + (r1 - r0) * (s - t0) / (t1 - t0);
		}
	}
	return points[points.length - 1][1];
}
/**
* Gera os pedidos da prancha. Depende só da prancha (nunca do desenho), então todo
* projeto enfrenta exatamente o mesmo tráfego. Os intervalos têm um pouco de
* irregularidade, mas sem rajadas aleatórias: os limites ficam nítidos. Rajada, só
* quando a prancha pede (`burst`), e sempre do mesmo tamanho.
*/
function arrivals(level) {
	const rng = mulberry32(level.seed);
	const out = [];
	const step = 10;
	for (const client of Object.keys(level.traffic).sort()) for (const s of level.traffic[client]) {
		const pick = s.keys ? zipfSampler(s.keys.count, s.keys.skew) : null;
		const burst = s.burst ?? 1;
		let acc = 0;
		let next = .3 + rng() * .7;
		for (let t = 0; t < level.duration * 1e3; t += step) {
			acc += rateAt(s.rate, t / 1e3) * step / 1e3 / burst;
			while (acc >= next) {
				for (let i = 0; i < burst; i++) out.push({
					t,
					client,
					kind: s.kind,
					key: pick ? pick(rng) : 0,
					...s.bot ? { bot: true } : {}
				});
				next += .6 + rng() * .8;
			}
		}
	}
	out.sort((a, b) => a.t - b.t);
	return out;
}
function emptyStats() {
	return {
		received: 0,
		done: 0,
		rejected: 0,
		lost: 0,
		hits: 0,
		misses: 0,
		peakQueue: 0,
		peakMem: 0
	};
}
function simulate(design, level) {
	const ag = new Agenda();
	const trafficEnd = level.duration * 1e3;
	/** Quanto o usuário espera. O aplicativo que tenta de novo segura ele por mais tempo. */
	const patience = level.retry ? level.retry.patience * 1e3 : TIMING.patience;
	const end = trafficEnd + Math.max(level.drain * 1e3, patience + 500);
	const n = design.nodes.length;
	/**
	* Modo avançado: a prancha traz o peso dos pacotes, e as máquinas contam CPU e memória
	* (ver o catálogo em `pieces.ts`). Sem isso, valem as vagas e os tempos fixos de sempre.
	*/
	const packets = level.packets;
	const mbOf = (req) => packets?.[req.kind]?.mb ?? 0;
	const memOf = (req) => packets?.[req.kind]?.mem ?? 0;
	/** O peso de uma peça no rodízio: os núcleos da máquina, ou o tamanho dela. */
	const weightOf = (r) => packets && usesMachine(r.kind) ? machineOf(r.node).vcpu : sizeOf(r.node);
	const hops = [];
	const fx = [];
	const events = [];
	const reqs = [];
	const noted = /* @__PURE__ */ new Set();
	const rts = design.nodes.map((node, i) => ({
		i,
		node,
		kind: node.kind,
		spec: specOf(node, packets),
		out: [],
		inn: [],
		up: true,
		visibleUp: true,
		faulty: false,
		lured: 0,
		slow: false,
		drag: 1,
		trip: 0,
		fails: 0,
		openUntil: 0,
		tokens: specOf(node, packets).cap,
		refilled: 0,
		epoch: 0,
		busy: 0,
		mem: 0,
		memCap: packets && usesMachine(node.kind) && node.kind !== "cache" ? memoryOf(machineOf(node)) : 1e400,
		waiting: [],
		active: /* @__PURE__ */ new Set(),
		rr: 0,
		rrRead: 0,
		store: /* @__PURE__ */ new Map(),
		fetching: /* @__PURE__ */ new Map(),
		lately: [],
		msgs: [],
		jobs: /* @__PURE__ */ new Set(),
		linked: false,
		promoted: false,
		stats: emptyStats()
	}));
	const byId = /* @__PURE__ */ new Map();
	for (const r of rts) byId.set(r.node.id, r);
	design.wires.forEach((w, wire) => {
		const a = byId.get(w.from);
		const b = byId.get(w.to);
		if (!a || !b || a === b) return;
		a.out.push({
			to: b,
			wire,
			open: 0
		});
		b.inn.push(a);
	});
	for (const r of rts) r.linked = r.kind === "replica" && r.inn.some((p) => p.kind === "db");
	function emit(tone, body) {
		events.push({
			t: ag.now,
			tone,
			...body
		});
	}
	/** Narra só a primeira vez que algo acontece (senão vira ruído). */
	function once(key, tone, body) {
		if (noted.has(key)) return;
		noted.add(key);
		emit(tone, body);
	}
	/** As marcas que os trechos de viagem de um pedido levam, pra animação desenhar diferente: robô, repetição, cópia velha. */
	const marks = (req) => ({
		...req.bot ? { bot: true } : {},
		...req.again ? { again: true } : {},
		...req.until !== void 0 ? { until: req.until } : {},
		...req.old ? { old: true } : {}
	});
	function call(from, o, msg, req, cb) {
		const d = hopMs(from.kind, o.to.kind);
		hops.push({
			wire: o.wire,
			dir: 1,
			t0: ag.now,
			t1: ag.now + d,
			req: req.id,
			kind: req.kind,
			shape: msg === "req" ? "req" : "sub",
			...marks(req)
		});
		leave(req);
		const ctx = {
			req,
			msg,
			from,
			to: o.to,
			wire: o.wire,
			cb,
			dead: false,
			replied: false,
			cpu: false,
			mem: 0
		};
		ag.after(d, () => receive(ctx));
	}
	const stays = /* @__PURE__ */ new Map();
	function leave(req) {
		const stay = stays.get(req.id);
		if (!stay || stay.at === null || req.gone) return;
		stay.spent.set(stay.at, (stay.spent.get(stay.at) ?? 0) + ag.now - stay.since);
		stay.at = null;
	}
	function enter(req, node) {
		if (req.gone) return;
		leave(req);
		const stay = stays.get(req.id);
		if (stay) Object.assign(stay, {
			at: node.i,
			since: ag.now
		});
		else stays.set(req.id, {
			at: node.i,
			since: ag.now,
			spent: /* @__PURE__ */ new Map()
		});
	}
	/**
	* A peça que mais segurou o pedido. Quando a resposta demora ou o usuário desiste, a culpa
	* é dela, e não da peça em que o pedido estava naquele instante: ele pode ter esperado cinco
	* segundos no servidor e acabado de chegar num banco folgado.
	*/
	function heldAt(req) {
		leave(req);
		let at = req.where;
		let most = 0;
		for (const [node, ms] of stays.get(req.id)?.spent ?? []) if (ms > most && rts[node].kind !== "client") [at, most] = [node, ms];
		return at;
	}
	function reply(ctx, r) {
		if (ctx.replied) return;
		ctx.replied = true;
		const d = hopMs(ctx.from.kind, ctx.to.kind);
		const shape = !r.ok ? "err" : ctx.msg === "get" && !r.hit ? "miss" : "ok";
		hops.push({
			wire: ctx.wire,
			dir: -1,
			t0: ag.now,
			t1: ag.now + d,
			req: ctx.req.id,
			kind: ctx.req.kind,
			shape,
			...marks(ctx.req)
		});
		leave(ctx.req);
		ag.after(d, () => {
			enter(ctx.req, ctx.from);
			ctx.cb(r);
		});
	}
	/** Aviso de mão única: não espera resposta (gravar no cache, replicar pro banco reserva). */
	function send(from, o, req, onArrive) {
		const d = hopMs(from.kind, o.to.kind);
		hops.push({
			wire: o.wire,
			dir: 1,
			t0: ag.now,
			t1: ag.now + d,
			req: req.id,
			kind: req.kind,
			shape: "aux",
			...marks(req)
		});
		ag.after(d, onArrive);
	}
	/** Registra que `node` não conseguiu atender, e devolve o erro pra quem chamou. */
	function fail(node, reason, type = "reject") {
		fx.push({
			t: ag.now,
			node: node.i,
			type
		});
		once(`fail:${reason}:${node.i}`, "bad", {
			code: "fail",
			reason,
			node: node.i
		});
		return {
			ok: false,
			reason,
			at: node.i
		};
	}
	function refuse(ctx, reason, type = "reject") {
		reply(ctx, fail(ctx.to, reason, type));
	}
	function receive(ctx) {
		const node = ctx.to;
		ctx.req.where = node.i;
		enter(ctx.req, node);
		if (!node.up) {
			node.stats.lost++;
			return refuse(ctx, "down", "lost");
		}
		node.stats.received++;
		if (ctx.req.again) node.stats.again = (node.stats.again ?? 0) + 1;
		if (node.faulty) {
			node.stats.rejected++;
			fx.push({
				t: ag.now,
				node: node.i,
				type: "reject"
			});
			return reply(ctx, {
				ok: false,
				reason: "fault",
				at: node.i
			});
		}
		switch (node.kind) {
			case "lb": return lbRecv(node, ctx);
			case "cdn": return cdnRecv(node, ctx);
			case "server": return admit(node, ctx, () => serverRun(node, ctx));
			case "cache": return admit(node, ctx, () => cacheRun(node, ctx));
			case "db":
			case "replica": return dbRecv(node, ctx);
			case "queue": return queueRecv(node, ctx);
			case "limiter": return limiterRecv(node, ctx);
			case "breaker": return breakerRecv(node, ctx);
			case "partner": return partnerRecv(node, ctx);
			default: return refuse(ctx, "no-handler");
		}
	}
	function admit(node, ctx, run) {
		if (packets) {
			const need = node.memCap === 1e400 ? 0 : memOf(ctx.req);
			if (node.mem + need > node.memCap) {
				node.stats.rejected++;
				return refuse(ctx, "memory");
			}
			node.mem += need;
			ctx.mem = need;
			if (node.mem > node.stats.peakMem) node.stats.peakMem = node.mem;
		}
		if (node.busy < node.spec.slots) {
			node.busy++;
			ctx.cpu = true;
			node.active.add(ctx);
			run();
		} else if (node.waiting.length < node.spec.queue) {
			node.waiting.push({
				ctx,
				run
			});
			if (node.waiting.length > node.stats.peakQueue) node.stats.peakQueue = node.waiting.length;
		} else {
			node.stats.rejected++;
			refuse(ctx, "overload");
		}
	}
	function finish(node, ctx, r) {
		if (ctx.dead) return;
		node.active.delete(ctx);
		node.mem -= ctx.mem;
		ctx.mem = 0;
		const held = ctx.cpu;
		if (held) {
			ctx.cpu = false;
			node.busy--;
		}
		node.stats.done++;
		reply(ctx, r);
		if (held) startNext(node);
	}
	/** Uma vaga ficou livre: entra o próximo da espera. */
	function startNext(node) {
		const next = node.waiting.shift();
		if (next) {
			node.busy++;
			next.ctx.cpu = true;
			node.active.add(next.ctx);
			next.run();
		}
	}
	/**
	* Modo avançado: esperar a resposta de outra peça não gasta CPU. O pedido devolve a
	* vCPU (e o próximo da espera entra), mas continua ocupando memória até sair.
	*/
	function yieldCpu(node, ctx) {
		if (!packets || !ctx.cpu) return;
		ctx.cpu = false;
		node.busy--;
		startNext(node);
	}
	function pick(node, kind) {
		return node.out.find((o) => o.to.kind === kind && o.to.visibleUp);
	}
	/**
	* A ordem do rodízio: cada vizinho entra tantas vezes quanto o tamanho dele, intercalado
	* (P, M → P, M, M). Com todos do mesmo tamanho é a própria lista, na ordem dos fios.
	*/
	function rotation(outs) {
		let most = 1;
		for (const o of outs) most = Math.max(most, weightOf(o.to));
		if (most === 1) return outs;
		const order = [];
		for (let k = 0; k < most; k++) for (const o of outs) if (weightOf(o.to) > k) order.push(o);
		return order;
	}
	function isData(o) {
		return o.to.kind === "db" || o.to.kind === "replica";
	}
	/** Leituras se revezam entre o banco principal e as réplicas. */
	function pickRead(node) {
		const c = rotation(node.out.filter((o) => isData(o) && o.to.visibleUp));
		return c.length ? c[node.rrRead++ % c.length] : void 0;
	}
	/** Escritas vão só pro principal (ou pra réplica que assumiu o lugar dele). */
	function pickPrimary(node) {
		return pick(node, "db") ?? node.out.find((o) => o.to.kind === "replica" && o.to.promoted && o.to.visibleUp);
	}
	function noData(node) {
		return fail(node, node.out.some(isData) ? "db-down" : node.kind === "worker" ? "worker-no-db" : "no-db");
	}
	function serverRun(node, ctx) {
		const req = ctx.req;
		ag.after(packets ? workMs(node.kind, req.kind, packets) : node.spec.work, () => {
			if (ctx.dead) return;
			if (req.kind === "static") {
				if (packets) finish(node, ctx, OK);
				else ag.after(node.spec.staticMs, () => finish(node, ctx, OK));
			} else if (req.kind === "read") {
				yieldCpu(node, ctx);
				readData(node, ctx, (r) => finish(node, ctx, r));
			} else if (req.kind === "write") {
				yieldCpu(node, ctx);
				if (!outside) return writeData(node, req, (r) => finish(node, ctx, r));
				const via = pick(node, "breaker") ?? pick(node, "partner");
				if (!via) return finish(node, ctx, fail(node, "no-partner"));
				call(node, via, "pay", req, (r) => {
					if (ctx.dead) return;
					if (!r.ok) return finish(node, ctx, r);
					writeData(node, req, (w) => finish(node, ctx, w));
				});
			} else {
				const q = pick(node, "queue");
				if (q) {
					yieldCpu(node, ctx);
					call(node, q, "enqueue", req, (r) => finish(node, ctx, r));
				} else ag.after(packets ? cpuMs(mbOf(req), SPEED.job) : node.spec.jobMs, () => {
					if (ctx.dead) return;
					yieldCpu(node, ctx);
					writeData(node, req, (r) => {
						if (r.ok && !ctx.dead) req.jobDone = ag.now;
						finish(node, ctx, r);
					});
				});
			}
		});
	}
	function readData(node, ctx, done) {
		const req = ctx.req;
		const cache = pick(node, "cache");
		const fromDb = (fill) => {
			const src = pickRead(node);
			if (!src) {
				if (fill) surrender(fill.to, req.key);
				return done(noData(node));
			}
			if (level.expires) twin(src.to, req.key);
			call(node, src, "read", req, (r) => {
				if (level.expires) searches.set(req.key, searches.get(req.key) - 1);
				if (fill && (ctx.dead || !r.ok)) surrender(fill.to, req.key);
				if (ctx.dead) return;
				if (r.ok && fill && fill.to.up) send(node, fill, req, () => put(fill.to, req.key));
				done(r);
			});
		};
		if (!cache) return fromDb(void 0);
		call(node, cache, "get", req, (r) => {
			if (r.ok && !r.hit && ctx.dead) surrender(cache.to, req.key);
			if (ctx.dead) return;
			if (r.ok && r.hit) return done(r);
			fromDb(r.ok ? cache : void 0);
		});
	}
	/** Quantas buscas de cada item estão em andamento no banco, nas pranchas em que a cópia vence. */
	const searches = /* @__PURE__ */ new Map();
	/** Mais uma busca deste item. Se já havia outra em andamento, o banco vai fazer o mesmo trabalho duas vezes. */
	function twin(db, key) {
		const others = searches.get(key) ?? 0;
		if (others) db.stats.same = (db.stats.same ?? 0) + 1;
		searches.set(key, others + 1);
	}
	function writeData(node, req, done) {
		const primary = pickPrimary(node);
		if (!primary) return done(noData(node));
		call(node, primary, "write", req, done);
	}
	/** Há um serviço de fora no desenho: as gravações dependem dele. */
	const outside = rts.some((r) => r.kind === "partner");
	/**
	* O limitador conta os pedidos por endereço de origem. Cada cliente de verdade manda
	* pouco e passa sempre. O robô é um endereço só mandando sem parar: passam `cap` por
	* segundo, e o resto volta com erro dali mesmo, sem chegar aos servidores.
	*/
	function limiterRecv(node, ctx) {
		const origin = node.out.find((o) => (o.to.kind === "lb" || o.to.kind === "server") && o.to.visibleUp);
		ag.after(node.spec.work, () => {
			if (ctx.req.bot) {
				const cap = node.spec.cap;
				node.tokens = Math.min(cap, node.tokens + (ag.now - node.refilled) / 1e3 * cap);
				node.refilled = ag.now;
				if (node.tokens < 1) {
					node.stats.rejected++;
					fx.push({
						t: ag.now,
						node: node.i,
						type: "reject"
					});
					once(`limiting:${node.i}`, "good", {
						code: "limiting",
						node: node.i
					});
					return reply(ctx, {
						ok: false,
						reason: "limited",
						at: node.i
					});
				}
				node.tokens -= 1;
			}
			if (!origin) return refuse(ctx, "cdn-no-origin");
			node.active.add(ctx);
			call(node, origin, "req", ctx.req, (r) => {
				node.active.delete(ctx);
				node.stats.done++;
				reply(ctx, r);
			});
		});
	}
	/** O serviço de fora responde sempre certo. Quando está lento, demora `RESILIENCE.stall`. */
	function partnerRecv(node, ctx) {
		node.active.add(ctx);
		ag.after(node.slow ? RESILIENCE.stall : node.spec.work, () => {
			node.active.delete(ctx);
			node.stats.done++;
			reply(ctx, OK);
		});
	}
	/**
	* O disjuntor repassa a chamada pro serviço de fora, mas não espera pra sempre: passado
	* `RESILIENCE.wait`, devolve erro e conta uma falha. Com `cap` falhas seguidas ele abre:
	* recusa na hora, sem nem chamar, por `RESILIENCE.open`. Depois deixa um pedido só passar
	* pra testar: se voltar bem, fecha; se não, abre de novo.
	*/
	function breakerRecv(node, ctx) {
		const partner = node.out.find((o) => o.to.kind === "partner");
		if (!partner) return refuse(ctx, "no-partner");
		if (node.trip === 1 && ag.now >= node.openUntil) node.trip = 2;
		else if (node.trip !== 0) {
			node.stats.rejected++;
			fx.push({
				t: ag.now,
				node: node.i,
				type: "reject"
			});
			return reply(ctx, {
				ok: false,
				reason: "breaker-open",
				at: node.i
			});
		}
		const probing = node.trip === 2;
		let settled = false;
		const failed = () => {
			node.fails++;
			if (probing || node.fails >= node.spec.cap) {
				const first = node.trip !== 1 && !probing;
				node.trip = 1;
				node.openUntil = ag.now + RESILIENCE.open;
				if (first) {
					fx.push({
						t: ag.now,
						node: node.i,
						type: "trip"
					});
					emit("warn", {
						code: "tripped",
						node: node.i,
						of: partner.to.i
					});
				}
			}
		};
		node.active.add(ctx);
		ag.after(RESILIENCE.wait, () => {
			if (settled) return;
			settled = true;
			node.active.delete(ctx);
			node.stats.rejected++;
			failed();
			fx.push({
				t: ag.now,
				node: node.i,
				type: "reject"
			});
			reply(ctx, {
				ok: false,
				reason: "breaker-timeout",
				at: node.i
			});
		});
		call(node, partner, "pay", ctx.req, (r) => {
			if (settled) return;
			settled = true;
			node.active.delete(ctx);
			if (r.ok) {
				node.fails = 0;
				node.stats.done++;
				if (probing) {
					node.trip = 0;
					fx.push({
						t: ag.now,
						node: node.i,
						type: "recover"
					});
					emit("good", {
						code: "reset",
						node: node.i
					});
				}
			} else failed();
			reply(ctx, r);
		});
	}
	function dbRecv(node, ctx) {
		const write = ctx.msg === "write";
		if (node.kind === "replica" && !node.promoted) {
			if (write) return refuse(ctx, "replica-readonly");
			if (!node.linked) return refuse(ctx, "replica-empty");
		}
		if (level.retry && insistsNow(design)) flooded(node, ctx);
		admit(node, ctx, () => {
			const own = packets ? workMs(node.kind, ctx.req.kind, packets) : write ? node.spec.writeMs : node.spec.readMs;
			ag.after(own * node.drag, () => {
				if (ctx.dead) return;
				if (write) {
					for (const o of node.out) if (o.to.kind === "replica" && o.to.up) send(node, o, ctx.req, noop);
				}
				finish(node, ctx, OK);
			});
		});
	}
	/** Avisa, uma vez, quando as repetições tomam conta do banco. */
	function flooded(node, ctx) {
		const { lately } = node;
		lately.push(ctx.req.again === true);
		if (lately.length > FLOOD.of) lately.shift();
		const again = lately.filter(Boolean).length;
		if (lately.length === FLOOD.of && again >= FLOOD.again) once(`flood:${node.i}`, "bad", {
			code: "flood",
			node: node.i,
			again,
			of: FLOOD.of
		});
	}
	/** Até quando vale uma cópia guardada agora. Só a do cache vence, e só se a prancha diz. */
	const lifeOf = (node) => level.expires && node.kind === "cache" ? ag.now + level.expires * 1e3 : 1e400;
	function put(node, key) {
		if (!node.up) return;
		node.store.delete(key);
		node.store.set(key, lifeOf(node));
		if (node.store.size > node.spec.cap) node.store.delete(node.store.keys().next().value);
		renewed(node, key);
		const waiting = node.fetching.get(key);
		node.fetching.delete(key);
		for (const ctx of waiting ?? []) {
			node.stats.hits++;
			finish(node, ctx, {
				ok: true,
				hit: true
			});
		}
	}
	/** Quem ia buscar a cópia nova caiu, ou não trouxe nada: o próximo da espera vai no lugar dele. */
	function surrender(node, key) {
		const waiting = node.fetching.get(key);
		if (!waiting) return;
		const next = waiting.shift();
		if (!next) {
			node.fetching.delete(key);
			return;
		}
		node.stats.misses++;
		finish(node, next, {
			ok: true,
			hit: false
		});
	}
	function lookup(node, key) {
		const until = node.store.get(key);
		const hit = until !== void 0 && until > ag.now;
		if (hit) {
			node.store.delete(key);
			node.store.set(key, until);
			node.stats.hits++;
		} else node.stats.misses++;
		const total = node.stats.hits + node.stats.misses;
		if (total >= 20 && node.stats.hits / total >= .5) once(`warm:${node.i}`, "good", {
			code: "cache-warm",
			node: node.i
		});
		return hit;
	}
	function cacheRun(node, ctx) {
		ag.after(packets ? cpuMs(mbOf(ctx.req), SPEED.lookup) : node.spec.work, () => {
			if (ctx.dead) return;
			const { req } = ctx;
			const until = node.store.get(req.key);
			if (!level.expires || until !== void 0 && until > ag.now) return finish(node, ctx, {
				ok: true,
				hit: lookup(node, req.key)
			});
			const how = chosen(node.node, "refill");
			const waiting = node.fetching.get(req.key);
			if (how === "all" || !waiting) {
				if (how !== "all") node.fetching.set(req.key, []);
				if (until !== void 0) wanted(node, req.key);
				return finish(node, ctx, {
					ok: true,
					hit: lookup(node, req.key)
				});
			}
			if (until !== void 0) wanted(node, req.key);
			if (how === "stale" && until !== void 0) {
				req.old = true;
				node.stats.hits++;
				node.stats.old = (node.stats.old ?? 0) + 1;
				return finish(node, ctx, {
					ok: true,
					hit: true
				});
			}
			waiting.push(ctx);
			node.stats.peakQueue = Math.max(node.stats.peakQueue, waiting.length);
			yieldCpu(node, ctx);
		});
	}
	/** Quantos pedidos vieram atrás de cada cópia vencida, até a nova ficar pronta. */
	const crowd = /* @__PURE__ */ new Map();
	function wanted(node, key) {
		const id = `${node.i}:${key}`;
		crowd.set(id, (crowd.get(id) ?? 0) + 1);
	}
	/** Chegou a cópia nova. Narra a primeira vez em que tinha mais de um atrás da mesma coisa. */
	function renewed(node, key) {
		const id = `${node.i}:${key}`;
		const count = crowd.get(id) ?? 0;
		crowd.delete(id);
		if (count > 1) once(`refill:${node.i}`, "info", {
			code: "refill",
			node: node.i,
			how: chosen(node.node, "refill"),
			others: count - 1
		});
	}
	function cdnRecv(node, ctx) {
		const req = ctx.req;
		node.active.add(ctx);
		const done = (r) => {
			if (ctx.dead) return;
			node.active.delete(ctx);
			node.stats.done++;
			reply(ctx, r);
		};
		const relay = (keep) => {
			const origin = node.out.find((o) => (o.to.kind === "lb" || o.to.kind === "server" || o.to.kind === "limiter") && o.to.visibleUp);
			if (!origin) return done(fail(node, "cdn-no-origin"));
			call(node, origin, "req", req, (r) => {
				if (ctx.dead) return;
				if (r.ok && keep) put(node, req.key);
				done(r);
			});
		};
		if (req.kind !== "static") return relay(false);
		ag.after(node.spec.work, () => {
			if (ctx.dead) return;
			if (lookup(node, req.key)) done({
				ok: true,
				hit: true
			});
			else relay(true);
		});
	}
	function lbRecv(node, ctx) {
		const servers = node.out.filter((o) => o.to.kind === "server");
		const alive = servers.filter((o) => o.to.visibleUp);
		if (!alive.length) return refuse(ctx, servers.length ? "lb-no-healthy" : "lb-empty");
		node.active.add(ctx);
		const o = choose(node, alive);
		o.open++;
		if (o.to.faulty && alive.length > 1 && packets && balanceOf(node.node) === "least" && ++node.lured === 5) emit("warn", {
			code: "lured",
			node: node.i,
			to: o.to.i
		});
		call(node, o, "req", ctx.req, (r) => {
			o.open--;
			if (ctx.dead) return;
			node.active.delete(ctx);
			node.stats.done++;
			reply(ctx, r);
		});
	}
	/**
	* Qual servidor recebe o próximo pedido. No modo básico é sempre o rodízio ponderado
	* pelo tamanho da máquina. No avançado vale o algoritmo escolhido no balanceador.
	*/
	function choose(node, alive) {
		const how = packets ? balanceOf(node.node) : "weighted";
		if (how === "least") {
			const start = node.rr % alive.length;
			let best = alive[start];
			let at = start;
			for (let k = 1; k < alive.length; k++) {
				const i = (start + k) % alive.length;
				if (alive[i].open < best.open) {
					best = alive[i];
					at = i;
				}
			}
			node.rr = at + 1;
			return best;
		}
		const order = how === "round" ? alive : rotation(alive);
		return order[node.rr++ % order.length];
	}
	function queueRecv(node, ctx) {
		if (node.msgs.length >= node.spec.cap) {
			node.stats.rejected++;
			return refuse(ctx, "queue-full");
		}
		node.msgs.push({
			req: ctx.req,
			attempts: 0,
			queue: node
		});
		ctx.req.jobAt = node.i;
		if (node.msgs.length > node.stats.peakQueue) node.stats.peakQueue = node.msgs.length;
		if (node.msgs.length >= 6) once(`backlog:${node.i}`, "info", {
			code: "backlog",
			node: node.i,
			depth: node.msgs.length
		});
		node.stats.done++;
		reply(ctx, OK);
		pump(node);
	}
	/** Entrega mensagens pros workers que têm vaga, revezando entre eles. */
	function pump(q) {
		if (!q.up) return;
		const workers = q.out.filter((o) => o.to.kind === "worker");
		let moved = workers.length > 0;
		while (q.msgs.length && moved) {
			moved = false;
			for (let k = 0; k < workers.length; k++) {
				const o = workers[(q.rr + k) % workers.length];
				const need = memOf(q.msgs[0].req);
				if (o.to.up && o.to.busy < o.to.spec.slots && o.to.mem + need <= o.to.memCap) {
					q.rr = (q.rr + k + 1) % workers.length;
					o.to.busy++;
					o.to.mem += need;
					if (o.to.mem > o.to.stats.peakMem) o.to.stats.peakMem = o.to.mem;
					deliver(q, o, q.msgs.shift());
					moved = true;
					break;
				}
			}
		}
	}
	function requeue(m) {
		m.req.jobAt = m.queue.i;
		m.queue.msgs.unshift(m);
		pump(m.queue);
	}
	function deliver(q, o, m) {
		const w = o.to;
		const epoch = w.epoch;
		const d = hopMs(q.kind, w.kind);
		hops.push({
			wire: o.wire,
			dir: 1,
			t0: ag.now,
			t1: ag.now + d,
			req: m.req.id,
			kind: m.req.kind,
			shape: "req"
		});
		ag.after(d, () => {
			if (w.epoch !== epoch) return requeue(m);
			m.req.jobAt = w.i;
			w.jobs.add(m);
			w.stats.received++;
			const need = memOf(m.req);
			let cpu = true;
			const settle = (r) => {
				if (w.epoch !== epoch || !w.jobs.has(m)) return;
				w.jobs.delete(m);
				if (cpu) w.busy--;
				w.mem -= need;
				if (r.ok) {
					m.req.jobDone = ag.now;
					w.stats.done++;
					hops.push({
						wire: o.wire,
						dir: -1,
						t0: ag.now,
						t1: ag.now + d,
						req: m.req.id,
						kind: m.req.kind,
						shape: "ok"
					});
					const idle = q.out.every((x) => x.to.kind !== "worker" || x.to.busy === 0 && (!packets || x.to.jobs.size === 0));
					if (!q.msgs.length && idle && noted.has(`backlog:${q.i}`)) once(`drained:${q.i}`, "good", {
						code: "drained",
						node: q.i
					});
				} else if (++m.attempts >= TIMING.attempts) {
					m.req.jobFail = r.reason;
					m.req.jobAt = r.at;
					w.stats.rejected++;
				} else ag.after(TIMING.retry, () => requeue(m));
				pump(q);
			};
			ag.after(packets ? cpuMs(mbOf(m.req), SPEED.job) : w.spec.jobMs, () => {
				if (w.epoch !== epoch || !w.jobs.has(m)) return;
				if (packets) {
					cpu = false;
					w.busy--;
					pump(q);
				}
				const primary = pickPrimary(w);
				if (!primary) return settle(noData(w));
				call(w, primary, "write", m.req, settle);
			});
		});
	}
	function crash(node) {
		if (!node.up) return;
		node.up = false;
		const epoch = ++node.epoch;
		fx.push({
			t: ag.now,
			node: node.i,
			type: "crash"
		});
		emit("bad", {
			code: "crash",
			node: node.i
		});
		const dropped = [...node.active, ...node.waiting.map((w) => w.ctx)];
		node.active.clear();
		node.waiting = [];
		node.busy = 0;
		node.mem = 0;
		node.store.clear();
		node.fetching.clear();
		node.stats.lost += dropped.length;
		for (const ctx of dropped) {
			ctx.dead = true;
			reply(ctx, {
				ok: false,
				reason: "down",
				at: node.i
			});
		}
		const orphans = [...node.jobs];
		node.jobs.clear();
		for (const m of orphans) requeue(m);
		ag.after(TIMING.detect, () => {
			if (node.epoch !== epoch) return;
			node.visibleUp = false;
			const by = node.inn.filter((p) => p.kind !== "client" && p.kind !== "db").map((p) => p.i);
			if (by.length) emit("info", {
				code: "detected",
				node: node.i,
				by
			});
		});
		if (node.kind === "db") {
			const heir = node.out.map((o) => o.to).find((r) => r.kind === "replica" && r.up);
			if (heir) ag.after(TIMING.failover, () => {
				if (node.up || !heir.up) return;
				heir.promoted = true;
				emit("good", {
					code: "promoted",
					node: heir.i,
					from: node.i
				});
			});
		}
	}
	function recover(node) {
		if (node.up) return;
		node.up = true;
		const epoch = ++node.epoch;
		fx.push({
			t: ag.now,
			node: node.i,
			type: "recover"
		});
		emit("good", {
			code: "recover",
			node: node.i
		});
		ag.after(TIMING.detect, () => {
			if (node.epoch === epoch) node.visibleUp = true;
		});
		if (node.kind === "worker") {
			for (const p of node.inn) if (p.kind === "queue") pump(p);
		}
	}
	/** Sobe uma versão com defeito: a peça segue no ar, respondendo erro. Ninguém é avisado. */
	function fault(node) {
		if (!node.up || node.faulty) return;
		node.faulty = true;
		fx.push({
			t: ag.now,
			node: node.i,
			type: "fault"
		});
		emit("bad", {
			code: "fault",
			node: node.i
		});
	}
	function mend(node) {
		if (!node.faulty) return;
		node.faulty = false;
		fx.push({
			t: ag.now,
			node: node.i,
			type: "recover"
		});
		emit("good", {
			code: "fixed",
			node: node.i
		});
	}
	/** O serviço de fora trava, ou o banco fica `factor` vezes mais lento: continua respondendo certo, mas demora. */
	function stall(node, factor) {
		if (node.slow) return;
		node.slow = true;
		node.drag = factor ?? 1;
		fx.push({
			t: ag.now,
			node: node.i,
			type: "fault"
		});
		emit("bad", {
			code: "slow",
			node: node.i,
			...factor ? { factor } : {}
		});
	}
	function unstall(node) {
		if (!node.slow) return;
		node.slow = false;
		node.drag = 1;
		fx.push({
			t: ag.now,
			node: node.i,
			type: "recover"
		});
		emit("good", {
			code: "fast",
			node: node.i
		});
	}
	function resolve(target) {
		if ("id" in target) return byId.get(target.id);
		const c = rts.filter((r) => r.kind === target.kind && r.up);
		if (!c.length) return void 0;
		if (target.pick === "first") return c[0];
		return c.reduce((a, b) => b.stats.received > a.stats.received ? b : a);
	}
	function settle(req, r) {
		req.t1 = ag.now;
		req.held = heldAt(req);
		if (r.ok) {
			req.ok = true;
			once("first-ok", "good", { code: "first-ok" });
		} else {
			req.reason = r.reason;
			req.at = r.at;
		}
	}
	function fire(a) {
		const client = byId.get(a.client);
		if (!client) return;
		const req = {
			id: reqs.length,
			kind: a.kind,
			client: client.i,
			key: a.key,
			t0: ag.now,
			t1: -1,
			ok: false,
			where: client.i,
			held: client.i,
			...a.bot ? { bot: true } : {}
		};
		reqs.push(req);
		client.stats.received++;
		const entry = client.out[0];
		if (!entry) return settle(req, fail(client, "no-entry"));
		ag.after(patience, () => {
			if (req.t1 < 0) quit(client, req, "timeout");
		});
		if (level.retry) return attempt(client, entry, req, level.retry, 1);
		call(client, entry, "req", req, (r) => {
			if (req.t1 < 0) settle(req, r);
		});
	}
	/** O erro que a última tentativa de um pedido trouxe, enquanto o aplicativo faz a pausa antes da próxima. */
	const refused = /* @__PURE__ */ new Map();
	/** Acabou sem resposta: o usuário cansou (`timeout`), ou o aplicativo não vai mais tentar (`no-answer`). */
	function quit(client, req, reason) {
		fx.push({
			t: ag.now,
			node: client.i,
			type: "timeout"
		});
		const error = refused.get(req.id);
		if (error) return settle(req, error);
		const at = heldAt(req);
		once(`fail:${reason}:${at}`, "bad", {
			code: "fail",
			reason,
			node: at
		});
		settle(req, {
			ok: false,
			reason,
			at
		});
	}
	/**
	* A tentativa número `n` de um pedido. O aplicativo espera `rules.answer` pela resposta. Sem
	* ela, ou com erro, faz o que o jogador escolheu: mostra o erro, manda de novo na hora, ou
	* manda de novo depois de uma pausa que dobra a cada vez.
	*/
	function attempt(client, entry, req, rules, n) {
		const how = chosen(client.node, "retry");
		const last = how === "never" || n >= rules.tries;
		const mine = {
			...req,
			until: ag.now + rules.answer * 1e3,
			...n > 1 ? { again: true } : {}
		};
		req.tries = n;
		const erred = refused.delete(req.id);
		if (n > 1) {
			client.stats.again = (client.stats.again ?? 0) + 1;
			if (!erred) once(`resend:${client.i}`, "warn", {
				code: "resend",
				node: client.i
			});
		}
		let over = false;
		const close = () => {
			if (over || req.t1 >= 0) return false;
			over = true;
			req.where = mine.where;
			if (mine.old) req.old = true;
			return true;
		};
		const again = () => {
			ag.after(how === "wait" ? rules.pause * 1e3 * 2 ** (n - 1) : 0, () => {
				if (req.t1 < 0) attempt(client, entry, req, rules, n + 1);
			});
		};
		ag.after(rules.answer * 1e3, () => {
			if (!close()) return;
			leave(mine);
			mine.gone = true;
			if (last) quit(client, req, "no-answer");
			else again();
		});
		call(client, entry, "req", mine, (r) => {
			if (!close()) return;
			if (r.ok || last) return settle(req, r);
			refused.set(req.id, r);
			again();
		});
	}
	const count = Math.floor(end / TIMING.sample) + 1;
	const frames = {
		dt: TIMING.sample,
		count,
		n,
		busy: new Uint16Array(count * n),
		queue: new Uint16Array(count * n),
		up: new Uint8Array(count * n),
		aux: new Float32Array(count * n),
		mem: new Uint16Array(count * n)
	};
	/** Quem espera no cache pela cópia que outro foi buscar. */
	const held = (r) => [...r.fetching.values()].reduce((sum, waiting) => sum + waiting.length, 0);
	function sample(f) {
		for (const r of rts) {
			const k = f * n + r.i;
			frames.busy[k] = r.busy;
			frames.queue[k] = r.kind === "queue" ? r.msgs.length : r.waiting.length + held(r);
			frames.up[k] = r.up ? r.faulty ? 2 : r.slow ? 3 : 1 : 0;
			frames.mem[k] = Math.min(65535, Math.round(r.mem));
			const looked = r.stats.hits + r.stats.misses;
			if (r.kind === "breaker") frames.aux[k] = r.trip === 1 ? 1 : r.trip === 2 ? .5 : 0;
			else if (r.kind === "limiter") frames.aux[k] = r.stats.rejected;
			else frames.aux[k] = r.kind === "replica" ? r.promoted ? 1 : 0 : looked ? r.stats.hits / looked : -1;
		}
	}
	level.phases.forEach((p, index) => {
		ag.at(p.from * 1e3, () => emit(p.tone === "calm" ? "info" : "warn", {
			code: "phase",
			index
		}));
	});
	for (const ev of level.events) ag.at(ev.at * 1e3, () => {
		const target = resolve(ev.target);
		if (!target) return;
		if (ev.type === "fault") {
			fault(target);
			if (ev.recoverAfter != null) ag.after(ev.recoverAfter * 1e3, () => mend(target));
			return;
		}
		if (ev.type === "slow") {
			stall(target, ev.factor);
			if (ev.recoverAfter != null) ag.after(ev.recoverAfter * 1e3, () => unstall(target));
			return;
		}
		crash(target);
		if (ev.recoverAfter != null) ag.after(ev.recoverAfter * 1e3, () => recover(target));
	});
	ag.at(trafficEnd, () => emit("info", { code: "traffic-end" }));
	for (const a of arrivals(level)) ag.at(a.t, () => fire(a));
	for (let f = 0; f < count; f++) ag.at(f * TIMING.sample, () => ag.after(0, () => sample(f)));
	ag.run(end);
	for (const req of reqs) {
		if (req.t1 < 0) settle(req, {
			ok: false,
			reason: "timeout",
			at: heldAt(req)
		});
		if (req.kind === "job" && req.ok && req.jobDone == null && !req.jobFail) req.jobFail = "job-stuck";
	}
	let maxHop = 0;
	let quiet = trafficEnd;
	for (const h of hops) {
		if (h.t1 - h.t0 > maxHop) maxHop = h.t1 - h.t0;
		if (h.t1 > quiet) quiet = h.t1;
	}
	for (const req of reqs) if (req.t1 > quiet) quiet = req.t1;
	quiet = Math.min(quiet, end);
	return {
		end,
		trafficEnd,
		quiet,
		hops,
		maxHop,
		fx,
		events,
		reqs,
		stats: rts.map((r) => r.stats),
		frames
	};
}
// src/engine/evaluate.ts
function costOf(design, level) {
	let total = 0;
	for (const node of design.nodes) total += specOf(node, level?.packets).cost;
	return total;
}
/** O pedido entra na conta de um requisito? Os do robô nunca entram: ele não é cliente. */
function matches(req, kinds) {
	return !req.bot && (!kinds || kinds.includes(req.kind));
}
/** p95 pelo método do posto mais próximo, sobre uma lista já ordenada. */
function p95(sorted) {
	if (!sorted.length) return NaN;
	return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * .95) - 1)];
}
function insertSorted(list, v) {
	let lo = 0;
	let hi = list.length;
	while (lo < hi) {
		const mid = lo + hi >> 1;
		if (list[mid] < v) lo = mid + 1;
		else hi = mid;
	}
	list.splice(lo, 0, v);
}
/**
* Mede um requisito e também a evolução dele quadro a quadro, pra interface
* mostrar o medidor subindo ou caindo durante o ensaio.
*/
function check(req, run, cost) {
	const { frames } = run;
	const series = new Float32Array(frames.count);
	if (req.type === "budget") {
		series.fill(cost);
		return {
			req,
			value: cost,
			pass: cost <= req.max,
			series
		};
	}
	if (req.type === "jobs") {
		const jobs = run.reqs.filter((r) => r.kind === "job" && !r.bot);
		const accepted = jobs.filter((r) => r.ok);
		const done = accepted.filter((r) => r.jobDone != null).sort((a, b) => a.jobDone - b.jobDone);
		const none = jobs.length ? 0 : 1;
		let i = 0;
		for (let f = 0; f < frames.count; f++) {
			const t = f * frames.dt;
			while (i < done.length && done[i].jobDone <= t) i++;
			series[f] = accepted.length ? i / accepted.length : none;
		}
		const value = accepted.length ? done.length / accepted.length : none;
		return {
			req,
			value,
			pass: value >= req.min,
			series
		};
	}
	if (req.type === "success" || req.type === "fresh" || req.type === "partner") {
		const fresh = req.type === "fresh";
		const routed = req.type === "partner";
		const pool = run.reqs.filter((r) => req.type === "success" ? matches(r, req.kinds) : fresh ? r.ok && matches(r, ["read"]) : matches(r, ["write"])).sort((a, b) => a.t1 - b.t1);
		const good = (r) => fresh ? !r.old : routed ? r.reason !== "no-partner" : r.ok;
		let i = 0;
		let ok = 0;
		for (let f = 0; f < frames.count; f++) {
			const t = f * frames.dt;
			while (i < pool.length && pool[i].t1 <= t) {
				if (good(pool[i])) ok++;
				i++;
			}
			series[f] = i ? ok / i : NaN;
		}
		const value = pool.length ? pool.filter(good).length / pool.length : fresh ? NaN : 1;
		return {
			req,
			value,
			pass: value >= req.min,
			series
		};
	}
	const pool = run.reqs.filter((r) => matches(r, req.kinds)).sort((a, b) => a.t1 - b.t1);
	const sorted = [];
	let i = 0;
	for (let f = 0; f < frames.count; f++) {
		const t = f * frames.dt;
		while (i < pool.length && pool[i].t1 <= t) {
			if (pool[i].ok) insertSorted(sorted, pool[i].t1 - pool[i].t0);
			i++;
		}
		series[f] = p95(sorted);
	}
	const value = p95(sorted);
	return {
		req,
		value,
		pass: value <= req.max,
		series
	};
}
/** Foi atendido, mas depois do tempo que este requisito pede? */
function isLate(r, req) {
	return r.ok && matches(r, req.kinds) && r.t1 - r.t0 > req.max;
}
/** Os pedidos foram atendidos, mas reprovaram o projeto: chegaram tarde, ou saíram de uma cópia vencida. */
var SERVED = ["late", "old"];
/** Os motivos em que faltou lugar pra atender: são os que uma divisão melhor também resolveria. */
var CROWDED = [
	"late",
	"timeout",
	"no-answer",
	"memory",
	"overload"
];
/** Que fatia do que chega numa peça cheia precisa ser repetição pra valer a pena dizer. */
var WASTE = .25;
/**
* De quanto do tempo de fila um vizinho precisa ter tido núcleo livre pra valer a pena dizer.
* Medido nas pranchas avançadas: daí pra cima, dividir os pedidos de outro jeito corta a
* demora em mais de 90% dos desenhos. Abaixo, quase nunca.
*/
var SPARE = .8;
/**
* O vizinho que estava com núcleo livre enquanto esta peça tinha fila, se havia um. Só no modo
* avançado: no básico não é o jogador quem escolhe como o balanceador divide. E só quando
* dividir de outro jeito ajuda. No rodízio ponderado não ajuda: ele já dá a cada um a parte dos
* núcleos dele, e o que falta à máquina pequena é núcleo, porque poucos pedidos juntos já enchem
* ela. No rodízio simples com um servidor respondendo erro, atrapalha: trocar pro menos conexões
* manda mais pedidos justamente pra ele.
*/
function spareBeside(run, design, level, node) {
	if (!level.packets) return void 0;
	const { nodes, wires } = design;
	const faulty = run.events.some((e) => e.code === "fault");
	const blind = new Set(nodes.flatMap((n) => n.kind === "lb" && balanceOf(n) !== "weighted" && !(faulty && balanceOf(n) === "round") ? [n.id] : []));
	const feeds = (i) => wires.flatMap((w) => w.to === nodes[i].id && blind.has(w.from) ? [w.from] : []);
	const front = feeds(node);
	const beside = nodes.flatMap((n, i) => i !== node && feeds(i).some((lb) => front.includes(lb)) ? [{
		i,
		slots: specOf(n, level.packets).slots,
		free: 0
	}] : []);
	const { frames } = run;
	let queued = 0;
	for (let at = 0; at < frames.count * frames.n; at += frames.n) {
		if (!frames.queue[at + node]) continue;
		queued++;
		for (const other of beside) if (frames.up[at + other.i] === 1 && frames.busy[at + other.i] < other.slots) other.free++;
	}
	const most = beside.reduce((best, other) => other.free > best.free ? other : best, {
		i: -1,
		free: 0
	});
	return most.free && most.free >= queued * SPARE ? most.i : void 0;
}
/**
* Quanto do que chegou nesta peça era repetição, se era bastante: o aplicativo mandando de novo
* na hora, ou vários pedidos buscando a mesma coisa no banco.
*/
function wasteAt(run, design, { packets }, node) {
	const { received, again = 0, same = 0 } = run.stats[node];
	const [kind, count] = insistsNow(design) && again >= same ? ["again", again] : ["same", same];
	if (!packets || !count || count < received * WASTE) return void 0;
	const piece = design.nodes[node];
	let work = kind === "same" ? -count * workMs(piece.kind, "read", packets) : 0;
	for (const hop of run.hops) if (hop.dir === 1 && hop.shape !== "aux" && !hop.again && design.wires[hop.wire].to === piece.id) work += workMs(piece.kind, hop.kind, packets);
	const short = work > specOf(piece, packets).slots * run.trafficEnd;
	return {
		kind,
		count,
		of: received,
		...short ? { short } : {}
	};
}
/**
* O que aconteceu com os pedidos, do que mais importa pro que menos importa. Quem demorou, e quem
* recebeu cópia vencida, só entra quando reprova: fora isso, coube no que a prancha tolera.
*/
function causes(run, design, level, checks) {
	const map = /* @__PURE__ */ new Map();
	const members = /* @__PURE__ */ new Map();
	const add = (cause, r) => {
		const key = `${cause.reason}:${cause.node}:${cause.job}`;
		const known = map.get(key);
		if (known) known.count++;
		else map.set(key, cause);
		const of = known ?? cause;
		const list = members.get(of);
		if (list) list.push(r);
		else members.set(of, [r]);
	};
	const limits = checks.flatMap(({ req, pass }) => req.type === "p95" && !pass ? [req] : []);
	const dated = checks.some(({ req, pass }) => req.type === "fresh" && !pass);
	for (const r of run.reqs) {
		if (r.bot) continue;
		if (!r.ok && r.reason) add({
			reason: r.reason,
			node: r.at ?? r.where,
			count: 1,
			job: false
		}, r);
		else if (r.ok && r.jobFail) add({
			reason: r.jobFail,
			node: r.jobAt ?? r.where,
			count: 1,
			job: true
		}, r);
		const req = limits.find((limit) => isLate(r, limit));
		if (req) add({
			reason: "late",
			node: r.held,
			count: 1,
			job: false,
			req
		}, r);
		if (dated && r.ok && r.old) add({
			reason: "old",
			node: r.where,
			count: 1,
			job: false
		}, r);
	}
	const all = [...map.values()].sort((a, b) => b.count - a.count);
	for (const c of all) {
		if (level.retry && (c.reason === "timeout" || c.reason === "no-answer")) {
			const insists = design.nodes.some((n) => n.kind === "client" && chosen(n, "retry") !== "never");
			c.after = (c.reason === "timeout" ? level.retry.patience : level.retry.answer) * 1e3;
			if (c.reason === "no-answer") c.tries = insists ? level.retry.tries : 1;
		}
		if (!CROWDED.includes(c.reason)) continue;
		const reqs = members.get(c) ?? [];
		const kind = design.nodes[c.node].kind;
		if (!level.packets && (kind === "db" || kind === "replica")) {
			const load = loadOf(run, c.node, reqs);
			if (load) c.load = load;
		}
		const behind = heldBy(run, design, level, c.node, reqs);
		const load = behind !== void 0 && design.nodes[behind].kind !== "partner" ? loadOf(run, behind, reqs) : void 0;
		if (behind !== void 0 && load?.parts[0].kind !== "write") {
			c.behind = behind;
			if (load) c.load = load;
		}
		const spare = spareBeside(run, design, level, c.node);
		if (spare !== void 0) c.spare = spare;
		const waste = wasteAt(run, design, level, c.node);
		if (waste) c.waste = waste;
	}
	const ranked = grouped(all, design).sort((a, b) => b.total - a.total).flatMap((group) => group.members);
	const late = ranked.filter((c) => SERVED.includes(c.reason));
	const lost = ranked.filter((c) => !SERVED.includes(c.reason));
	if (checks.some((c) => !c.pass && c.req.type === "partner")) lost.sort((a, b) => Number(b.reason === "no-partner") - Number(a.reason === "no-partner"));
	const failed = (type) => checks.some((c) => !c.pass && c.req.type === type);
	const rank = (c) => !c.job ? 2 : c.reason === "db-down" || c.reason === "worker-no-db" ? 0 : 1;
	if (failed("jobs") && !failed("success")) lost.sort((a, b) => rank(a) - rank(b));
	if (!lossFails(checks)) return [...late, ...lost];
	return [
		...lost.slice(0, 1),
		...late.slice(0, 1),
		...lost.slice(1),
		...late.slice(1)
	];
}
var lossFails = (checks) => checks.some((c) => !c.pass && (c.req.type === "success" || c.req.type === "jobs" || c.req.type === "partner"));
function evaluate(run, design, level) {
	const cost = costOf(design, level);
	const checks = level.requirements.map((r) => check(r, run, cost));
	return {
		passed: checks.every((c) => c.pass),
		checks,
		causes: causes(run, design, level, checks),
		total: run.reqs.filter((r) => !r.bot).length,
		ok: run.reqs.filter((r) => r.ok && !r.bot).length,
		cost
	};
}
/** O tempo de resposta medido. Sem nenhum pedido atendido não há tempo: é o pior de todos. */
function timeOf(verdict) {
	const value = verdict.checks.find((c) => c.req.type === "p95")?.value ?? 0;
	return Number.isNaN(value) ? 1e400 : value;
}
/**
* Qual de dois ensaios do mesmo desenho foi pior: o que descumpriu mais requisitos. No empate,
* o que perdeu mais pedidos. Se a perda coube nos dois, o mais lento: entre aprovados é o de
* nota menor (o custo é o mesmo), e entre reprovados é o que mostra melhor o que reprovou.
*/
function isWorse(a, b) {
	const broken = (v) => v.checks.filter((c) => !c.pass).length;
	if (broken(a) !== broken(b)) return broken(a) > broken(b);
	const [slow, lost] = [timeOf(a) - timeOf(b), b.ok - a.ok];
	return (lossFails(a.checks) || lossFails(b.checks) ? lost || slow : slow || lost) > 0;
}
/**
* Roda o ensaio e já devolve o laudo junto. Se a prancha diz que qualquer peça de um tipo
* pode cair, roda uma vez pra cada uma e devolve o pior: o projeto passa se aguentar todas.
*/
function runTest(design, level) {
	const kind = level.events.flatMap((e) => "pick" in e.target && e.target.pick === "each" ? [e.target.kind] : [])[0];
	const all = [];
	design.nodes.forEach((piece, node) => {
		if (piece.kind !== kind) return;
		const events = level.events.map((e) => "pick" in e.target && e.target.pick === "each" ? {
			...e,
			target: { id: piece.id }
		} : e);
		const run = simulate(design, {
			...level,
			events
		});
		all.push({
			node,
			run,
			verdict: evaluate(run, design, level)
		});
	});
	if (!all.length) {
		const run = simulate(design, level);
		return {
			...run,
			verdict: evaluate(run, design, level)
		};
	}
	let worst = 0;
	all.forEach((c, i) => {
		if (isWorse(c.verdict, all[worst].verdict)) worst = i;
	});
	return {
		...all[worst].run,
		verdict: all[worst].verdict,
		cases: {
			all,
			worst
		}
	};
}
// src/game/medals.ts
/**
* O ouro de cada folha. Saiu de uma busca por todas as combinações de peças e tamanhos
* dentro do orçamento, cada uma rodada no ensaio do jogo: a mais barata que atende 99%
* dos pedidos; onde nenhuma chega a 99%, a mais barata entre as que atendem o máximo que
* a folha deixa. O par.test.ts refaz a busca e acusa se algum número aqui ficar diferente,
* por exemplo depois de rebalancear uma folha.
*/
var GOLD = {
	"no-ar": {
		cost: 300,
		success: .99
	},
	"maquina-maior": {
		cost: 420,
		success: .99
	},
	"saiu-no-jornal": {
		cost: 880,
		success: .99
	},
	"pane-as-seis": { cost: 540 },
	cardapio: {
		cost: 600,
		success: .99
	},
	"nota-fiscal": {
		cost: 610,
		success: .99
	},
	"foto-de-pao": {
		cost: 470,
		success: .99
	},
	"banco-tropecou": { cost: 760 },
	"robo-na-porta": {
		cost: 680,
		success: .99
	},
	"parceiro-travou": { cost: 670 },
	"dia-das-maes": {
		cost: 940,
		success: .99
	},
	"encurtador-1": {
		cost: 420,
		success: .99
	},
	"encurtador-2": {
		cost: 600,
		success: .99
	},
	"encurtador-3": {
		cost: 660,
		success: .976
	},
	"notificacoes-1": {
		cost: 610,
		success: .99
	},
	"notificacoes-2": {
		cost: 690,
		success: .99
	},
	"notificacoes-3": {
		cost: 770,
		success: .99
	},
	"video-1": {
		cost: 660,
		success: .99
	},
	"video-2": {
		cost: 720,
		success: .99
	},
	"video-3": {
		cost: 940,
		success: .99
	},
	"loja-1": {
		cost: 590,
		success: .99
	},
	"loja-2": {
		cost: 1040,
		success: .99
	},
	"loja-3": { cost: 1490 },
	"feed-1": {
		cost: 700,
		success: .99
	},
	"feed-2": {
		cost: 1150,
		success: .99
	},
	"feed-3": { cost: 1490 }
};
/** O que o ouro pede numa folha. As do modo avançado não têm: lá a régua são as soluções enviadas. */
function goldOf(levelId) {
	return GOLD[levelId];
}
/** A fração de pedidos atendidos chega na meta? A folga cobre o banco, que guarda a fração com precisão simples. */
function reaches(success, goal) {
	return goal === void 0 || success >= goal - 1e-6;
}
/**
* A medalha de um projeto aprovado com este custo e esta fração de pedidos atendidos. No
* modo avançado ainda não há medalha por custo (null): ela sai da comparação com as
* soluções que as pessoas mandarem.
*/
function medalOf(levelId, cost, success) {
	const gold = goldOf(levelId);
	if (!gold) return null;
	if (cost <= gold.cost && reaches(success, gold.success)) return "gold";
	if (cost <= gold.cost * 1.2) return "silver";
	return "bronze";
}
var RANK = {
	gold: 3,
	silver: 2,
	bronze: 1
};
/**
* Qual de duas aprovações vale mais na mesma folha: a de medalha melhor e, empatando, a
* mais barata. Negativo quando `a` é melhor. É a régua de "melhor solução" em todo lugar:
* no progresso guardado, ao juntar com a conta e na galeria.
*/
function compareApproved(levelId, a, b) {
	const ma = medalOf(levelId, a.cost, a.success);
	const mb = medalOf(levelId, b.cost, b.success);
	return (mb ? RANK[mb] : 0) - (ma ? RANK[ma] : 0) || a.cost - b.cost;
}
// src/game/points.ts
/** Uma casa decimal, com meio pra cima. A folga é pra 40,65 não virar 40,6 por erro de ponto flutuante. */
var round = (value) => Math.round(value * 10 + 1e-6) / 10;
/** Os pontos de uma parte: 0 no limite, 100 em zero. */
function partPoints(value, limit) {
	return round(Math.max(0, Math.min(100, 100 * (1 - value / limit))));
}
/** Os limites que servem de régua: o tempo de resposta máximo e o orçamento da prancha. */
function limitsOf(level) {
	let time = null;
	let cost = null;
	for (const req of level.requirements) {
		if (req.type === "p95") time = req.max;
		if (req.type === "budget") cost = req.max;
	}
	return time !== null && cost !== null ? {
		time,
		cost
	} : null;
}
/** A nota de um ensaio aprovado. Reprovado não tem nota. */
function pointsOf(level, verdict) {
	const limits = limitsOf(level);
	const measured = verdict.checks.find((c) => c.req.type === "p95");
	if (!verdict.passed || !limits || !measured) return null;
	const ms = Math.round(measured.value / 10) * 10;
	const time = {
		points: partPoints(ms, limits.time),
		value: ms,
		limit: limits.time,
		weight: level.weights.time
	};
	const cost = {
		points: partPoints(verdict.cost, limits.cost),
		value: verdict.cost,
		limit: limits.cost,
		weight: level.weights.cost
	};
	return {
		total: round(time.points * time.weight + cost.points * cost.weight),
		time,
		cost
	};
}
// src/game/score.ts
/**
* Suba este número quando mudar o jeito de o simulador calcular (não os números das
* peças nem das pranchas, que já entram na versão sozinhos): toda nota antiga deixa de valer.
*/
var ENGINE_VERSION = 1;
/** As peças que entraram depois: só contam na versão das pranchas que usam alguma. */
var SENIOR_KINDS = Object.keys(SPECS).filter((kind) => !CLASSIC_KINDS.includes(kind));
/** FNV-1a de 32 bits, em hexadecimal: curto e estável, só pra saber se algo mudou. */
function hash(text) {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
	return (h >>> 0).toString(16).padStart(8, "0");
}
/**
* Folha que mudou de lugar na ordem sem mudar em mais nada: a versão dela continua a do
* número com que foi publicada, pra galeria não recomeçar só por causa da ordem.
*/
var PUBLISHED_AS = { "dia-das-maes": 9 };
/**
* A versão de uma prancha: muda quando muda qualquer coisa que mexe na nota (tráfego,
* quedas, requisitos, estoque, o preço ou a capacidade das peças). A galeria só mostra
* soluções da versão atual, então mudar uma prancha recomeça a galeria dela.
*/
function levelVersion(level) {
	const published = PUBLISHED_AS[level.id];
	if (published !== void 0) level = {
		...level,
		number: published
	};
	const catalog = level.packets ? {
		MACHINES,
		SPEED
	} : {};
	const classic = Object.fromEntries(CLASSIC_KINDS.map((kind) => [kind, SPECS[kind]]));
	const extra = SENIOR_KINDS.filter((kind) => level.inventory[kind] || level.preset.nodes.some((n) => n.kind === kind));
	const senior = extra.length ? {
		SENIOR: Object.fromEntries(extra.map((kind) => [kind, SPECS[kind]])),
		RESILIENCE
	} : {};
	return hash(JSON.stringify({
		engine: ENGINE_VERSION,
		level,
		SPECS: classic,
		SIZE_COSTS,
		TIMING,
		...catalog,
		...senior
	}));
}
/** As peças (com tamanho, máquina e escolhas) e as ligações, em ordem estável. Mover peça não muda a solução. */
function fingerprint(design) {
	const nodes = design.nodes.map((n) => [
		n.id,
		n.kind,
		sizeOf(n),
		n.machine,
		...CHOICE_IDS.map((id) => n[id])
	].filter(Boolean).join(":")).sort();
	const wires = design.wires.map((w) => `${w.from}>${w.to}`).sort();
	return `${nodes.join(",")}|${wires.join(",")}`;
}
function p95Of(times) {
	if (!times.length) return null;
	const sorted = [...times].sort((a, b) => a - b);
	return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * .95) - 1)]);
}
/**
* Roda o ensaio de um desenho mandado de fora (do navegador, pela rede) e dá a nota.
* Devolve null se a prancha não existe ou se o desenho não é válido pra ela: peça que
* o estoque não tem, ligação proibida, tamanho que a prancha não deixa. Nesses casos
* `restore` volta pro desenho original da prancha, e a diferença denuncia.
*/
function scoreDesign(levelId, raw) {
	const level = SHEETS.find((l) => l.id === levelId);
	if (!level) return null;
	const design = restore(raw, level);
	let claimed;
	try {
		claimed = fingerprint(raw);
	} catch {
		return null;
	}
	if (claimed !== fingerprint(design)) return null;
	const res = runTest(design, level);
	const served = res.reqs.filter((r) => !r.bot && r.ok);
	return {
		levelId,
		version: levelVersion(level),
		passed: res.verdict.passed,
		cost: res.verdict.cost,
		success: successOf(res),
		p95: p95Of(served.map((r) => r.t1 - r.t0)),
		pieces: design.nodes.length,
		wires: design.wires.length,
		fingerprint: fingerprint(design),
		points: level.kind === "advanced" ? pointsOf(level, res.verdict)?.total ?? null : null
	};
}
/** A fração dos pedidos dos clientes que foi atendida. Os pedidos de robô ficam fora da conta. */
function successOf(run) {
	let asked = 0;
	let served = 0;
	for (const r of run.reqs) {
		if (r.bot) continue;
		asked++;
		if (r.ok) served++;
	}
	return asked ? served / asked : 1;
}
/**
* Qual de duas soluções é melhor: primeiro a que passou; no modo avançado, a de maior
* nota; nas outras, a de medalha melhor (`compareApproved`); depois a que gastou menos; no empate, a que respondeu mais rápido; depois a que
* atendeu mais; por fim, o desenho mais enxuto. A função `submit` usa isso pra guardar só
* a melhor de cada jogador.
*/
function compareScores(a, b) {
	if (a.passed !== b.passed) return a.passed ? -1 : 1;
	if (a.points !== null && b.points !== null && a.points !== b.points) return b.points - a.points;
	if (a.passed && b.passed && a.levelId === b.levelId) {
		const byMedal = compareApproved(a.levelId, a, b);
		if (byMedal) return byMedal;
	}
	if (a.cost !== b.cost) return a.cost - b.cost;
	const pa = a.p95 ?? 1e400;
	const pb = b.p95 ?? 1e400;
	if (pa !== pb) return pa - pb;
	if (a.success !== b.success) return b.success - a.success;
	return a.pieces + a.wires - (b.pieces + b.wires);
}
// src/game/solutions.ts
/**
* Soluções de referência, usadas só pelos testes: provam que toda prancha tem saída
* respeitando as peças disponíveis e o orçamento. Não entram no jogo.
*/
var Draft = class {
	design;
	level;
	constructor(level) {
		this.level = level;
		this.design = structuredClone(level.preset);
	}
	add(kind, x, y) {
		if (!canAdd(this.design, this.level, kind)) throw new Error(`prancha ${this.level.id}: não há mais ${kind} disponível`);
		const { design, id } = addPiece(this.design, kind, x, y);
		this.design = design;
		return id;
	}
	wire(a, b) {
		if (this.design.wires.some((w) => w.from === a && w.to === b || w.from === b && w.to === a)) return this;
		const { design, verdict } = addWire(this.design, a, b);
		if (!verdict.ok) throw new Error(`prancha ${this.level.id}: ${a} × ${b}: ${verdict.why.code}`);
		this.design = design;
		return this;
	}
	/** Tira a ligação entre duas peças. */
	unwire(a, b) {
		const wire = this.design.wires.find((w) => w.from === a && w.to === b || w.from === b && w.to === a);
		if (!wire) throw new Error(`prancha ${this.level.id}: ${a} e ${b} não estão ligadas`);
		this.design = removeWire(this.design, wire.id);
		return this;
	}
	/** Modo avançado: põe a peça numa máquina do catálogo. */
	machine(id, machine) {
		if (!this.level.packets) throw new Error(`prancha ${this.level.id}: não usa o catálogo de máquinas`);
		const next = setMachine(this.design, id, machine);
		if (next === this.design) throw new Error(`prancha ${this.level.id}: ${id} não muda pra máquina ${machine}`);
		this.design = next;
		return this;
	}
	/** Modo avançado: escolhe o algoritmo do balanceador. */
	balance(id, balance) {
		return this.choose(id, "balance", balance);
	}
	/** Modo avançado: troca uma escolha da peça que não é de máquina. */
	choose(id, what, value) {
		if (!CHOICES[what].open(this.level)) throw new Error(`prancha ${this.level.id}: não tem a escolha ${what}`);
		const next = setChoice(this.design, id, what, value);
		if (next === this.design) throw new Error(`prancha ${this.level.id}: ${id} não muda pra ${value}`);
		this.design = next;
		return this;
	}
	resize(id, size) {
		if (!this.level.resize) throw new Error(`prancha ${this.level.id}: não dá pra trocar o tamanho das máquinas`);
		const next = resizePiece(this.design, id, size);
		if (next === this.design) throw new Error(`prancha ${this.level.id}: ${id} não muda pro tamanho ${size}`);
		this.design = next;
		return this;
	}
	ids(kind) {
		return this.design.nodes.filter((n) => n.kind === kind).map((n) => n.id);
	}
};
var USERS = "client-1";
/**
* O esqueleto que as pranchas em branco pedem pra montar de novo: balanceador, tantos
* servidores e um banco, com os usuários entrando pelo balanceador.
*/
function skeleton(d, servers) {
	const lb = d.add("lb", 260, 300);
	const db = d.add("db", 920, 300);
	d.wire(USERS, lb);
	const ids = [];
	for (let i = 0; i < servers; i++) {
		const s = d.add("server", 480, 120 + i * 120);
		d.wire(lb, s).wire(s, db);
		ids.push(s);
	}
	return {
		lb,
		servers: ids,
		db
	};
}
var SOLUTIONS = {
	"no-ar": (d) => {
		const server = d.add("server", 480, 300);
		const db = d.add("db", 920, 300);
		d.wire(USERS, server).wire(server, db);
	},
	"maquina-maior": (d) => {
		d.resize("server-1", 2);
	},
	"saiu-no-jornal": (d) => {
		const lb = d.add("lb", 260, 300);
		for (const y of [
			60,
			180,
			420
		]) d.add("server", 480, y);
		d.wire(USERS, lb);
		for (const s of d.ids("server")) d.wire(lb, s).wire(s, "db-1");
		d.resize("db-1", 2);
	},
	"pane-as-seis": (d) => {
		d.resize("server-1", 1);
		const s = d.add("server", 480, 500);
		d.wire("lb-1", s).wire(s, "db-1");
	},
	cardapio: (d) => {
		const { servers } = skeleton(d, 3);
		const cache = d.add("cache", 700, 20);
		for (const s of servers) d.wire(s, cache);
	},
	"nota-fiscal": (d) => {
		const { servers, db } = skeleton(d, 2);
		const queue = d.add("queue", 700, 440);
		const w1 = d.add("worker", 920, 380);
		const w2 = d.add("worker", 920, 500);
		for (const s of servers) d.wire(s, queue);
		d.wire(queue, w1).wire(queue, w2).wire(w1, db).wire(w2, db);
	},
	"foto-de-pao": (d) => {
		const { lb } = skeleton(d, 2);
		const cdn = d.add("cdn", 40, 140);
		d.wire(USERS, cdn).wire(cdn, lb);
	},
	"banco-tropecou": (d) => {
		const { servers, db } = skeleton(d, 3);
		const cache = d.add("cache", 700, 20);
		const replica = d.add("replica", 920, 460);
		d.wire(db, replica);
		for (const s of servers) d.wire(s, cache).wire(s, replica);
	},
	"robo-na-porta": (d) => {
		const { lb, servers } = skeleton(d, 3);
		const cache = d.add("cache", 700, 20);
		for (const s of servers) d.wire(s, cache);
		const limiter = d.add("limiter", 140, 460);
		d.wire(USERS, limiter).wire(limiter, lb);
	},
	"parceiro-travou": (d) => {
		const { servers } = skeleton(d, 4);
		const cache = d.add("cache", 700, 20);
		const breaker = d.add("breaker", 700, 220);
		d.wire(breaker, "partner-1");
		for (const s of servers) d.wire(s, cache).wire(s, breaker);
	},
	"dia-das-maes": (d) => capstone(d, {}),
	laboratorio: (d) => {
		const server = d.add("server", 480, 300);
		const db = d.add("db", 920, 300);
		const queue = d.add("queue", 700, 480);
		const w1 = d.add("worker", 920, 460);
		const w2 = d.add("worker", 700, 60);
		d.machine(server, "G2").machine(db, "G2").machine(w1, "C4").machine(w2, "C2");
		d.wire(USERS, server).wire(server, db).wire(server, queue);
		d.wire(queue, w1).wire(queue, w2).wire(w1, db).wire(w2, db);
	},
	embarque: (d) => {
		const lb = d.add("lb", 260, 300);
		const db = d.add("db", 920, 300);
		const cache = d.add("cache", 700, 40);
		d.machine(db, "C2").wire(USERS, lb);
		for (const y of [
			140,
			300,
			460
		]) {
			const s = d.add("server", 480, y);
			d.machine(s, "G2").wire(lb, s).wire(s, db).wire(s, cache);
		}
	},
	matricula: (d) => {
		const lb = d.add("lb", 260, 300);
		const db = d.add("db", 920, 300);
		d.machine(db, "C2").balance(lb, "weighted").wire(USERS, lb);
		d.machine(d.add("server", 700, 60), "C4").machine(d.add("server", 700, 480), "C2");
		for (const s of d.ids("server")) d.wire(lb, s).wire(s, db);
	},
	"ultimo-dia": (d) => {
		const lb = d.add("lb", 260, 300);
		const db = d.add("db", 920, 300);
		d.machine(db, "C2").balance(lb, "least").wire(USERS, lb);
		for (const y of [
			20,
			140,
			260,
			380,
			480
		]) {
			const s = d.add("server", 480, y);
			d.machine(s, "C2").wire(lb, s).wire(s, db);
		}
	},
	deploy: (d) => {
		const [lb] = d.ids("lb");
		const db = d.add("db", 920, 300);
		d.machine(db, "C2").balance(lb, "round");
		for (const y of [
			0,
			100,
			200,
			300,
			400,
			480
		]) {
			const s = d.add("server", 480 + (y % 200 === 0 ? 0 : 140), y);
			d.machine(s, "G2").wire(lb, s).wire(s, db);
		}
		d.wire(USERS, lb);
	},
	resultado: (d) => {
		const lb = d.add("lb", 260, 300);
		const db = d.add("db", 920, 300);
		d.choose(USERS, "retry", "wait").machine(db, "C4").wire(USERS, lb);
		for (const y of [180, 420]) {
			const s = d.add("server", 480, y);
			d.machine(s, "C4").wire(lb, s).wire(s, db);
		}
	},
	placar: (d) => {
		const server = d.add("server", 480, 300);
		const db = d.add("db", 920, 300);
		const cache = d.add("cache", 700, 60);
		d.machine(server, "G4").machine(db, "C2").choose(cache, "refill", "one");
		d.wire(USERS, server).wire(server, db).wire(server, cache);
	},
	"encurtador-1": (d) => shortener(d, 1),
	"encurtador-2": (d) => shortener(d, 2),
	"encurtador-3": (d) => shortener(d, 3),
	"notificacoes-1": (d) => notifier(d, 1),
	"notificacoes-2": (d) => notifier(d, 2),
	"notificacoes-3": (d) => notifier(d, 3),
	"video-1": (d) => videoSite(d, 1),
	"video-2": (d) => videoSite(d, 2),
	"video-3": (d) => videoSite(d, 3),
	"loja-1": (d) => store(d, 1),
	"loja-2": (d) => store(d, 2),
	"loja-3": (d) => store(d, 3),
	"feed-1": (d) => feed(d, 1),
	"feed-2": (d) => feed(d, 2),
	"feed-3": (d) => feed(d, 3)
};
/**
* O encurtador de links até a etapa `step`, como alguém que respondeu cada pergunta na
* ordem: balanceador e servidores (1), cache (2), réplica (3).
*/
function shortener(d, step, servers = 3) {
	const lb = d.add("lb", 260, 300);
	for (let i = 0; i < servers; i++) d.add("server", 480, 140 + i * 140);
	const db = d.add("db", 920, 300);
	d.wire(USERS, lb);
	for (const s of d.ids("server")) d.wire(lb, s).wire(s, db);
	if (step >= 2) {
		const cache = d.add("cache", 700, 40);
		for (const s of d.ids("server")) d.wire(s, cache);
	}
	if (step >= 3) {
		const replica = d.add("replica", 920, 440);
		d.wire(db, replica);
		for (const s of d.ids("server")) d.wire(s, replica);
	}
}
/**
* O sistema de avisos até a etapa `step`, como alguém que respondeu cada pergunta na
* ordem: fila e dois workers (1), mais um servidor e um worker pra campanha (2), e um
* worker de sobra pra quando um cair (3).
*/
function notifier(d, step, o = {}) {
	const servers = o.servers ?? (step >= 2 ? 3 : 2);
	const workers = o.workers ?? step + 1;
	const lb = d.add("lb", 260, 300);
	for (let i = 0; i < servers; i++) d.add("server", 480, 20 + i * 130);
	const db = d.add("db", 920, 60);
	d.wire(USERS, lb);
	for (const s of d.ids("server")) d.wire(lb, s).wire(s, db);
	if (o.queue === false) return;
	const queue = d.add("queue", 680, 440);
	for (const s of d.ids("server")) d.wire(s, queue);
	for (let i = 0; i < workers; i++) {
		const w = d.add("worker", 840 + i % 2 * 140, 240 + Math.floor(i / 2) * 120);
		d.wire(queue, w).wire(w, db);
	}
}
function store(d, step, o = {}) {
	const PAYMENT = "partner-1";
	const spots = [
		[560, 40],
		[560, 220],
		[560, 400],
		[690, 130],
		[690, 310],
		[690, 480]
	];
	const lb = d.add("lb", 430, 240);
	const servers = spots.slice(0, o.servers ?? [
		3,
		5,
		6
	][step - 1]).map(([x, y]) => d.add("server", x, y));
	const db = d.add("db", 830, 240);
	let entry = USERS;
	if (o.cdn ?? true) {
		const cdn = d.add("cdn", 170, 240);
		d.wire(entry, cdn);
		entry = cdn;
	}
	if (o.limiter ?? step >= 3) {
		const limiter = d.add("limiter", 300, 240);
		d.wire(entry, limiter);
		entry = limiter;
	}
	d.wire(entry, lb);
	let pay = PAYMENT;
	if (o.breaker ?? step >= 3) {
		pay = d.add("breaker", 830, 40);
		d.wire(pay, PAYMENT);
	}
	for (const s of servers) d.wire(lb, s).wire(s, db).wire(s, pay);
	if (step < 2) return;
	if (o.cache ?? true) {
		const cache = d.add("cache", 830, 130);
		for (const s of servers) d.wire(s, cache);
	}
	if (o.replica ?? step >= 3) {
		const replica = d.add("replica", 830, 350);
		d.wire(db, replica);
		for (const s of servers) d.wire(s, replica);
	}
	if (o.queue ?? true) {
		const queue = d.add("queue", 830, 460);
		for (const s of servers) d.wire(s, queue);
		for (const [x, y] of [
			[960, 240],
			[960, 350],
			[960, 460]
		].slice(0, o.workers ?? (step >= 3 ? 3 : 2))) {
			const worker = d.add("worker", x, y);
			d.wire(queue, worker).wire(worker, db);
		}
	}
}
/**
* O site de vídeos até a etapa `step`: CDN pra assistir e fila pra enviar (1), cache pra
* página do vídeo viral (2), e mais servidores pra perder um sem cair (3).
*/
function videoSite(d, step, o = {}) {
	const servers = o.servers ?? (step >= 3 ? 4 : 2);
	const lb = d.add("lb", 260, 300);
	for (let i = 0; i < servers; i++) d.add("server", 480, 20 + i * 130);
	const db = d.add("db", 920, 60);
	if (o.cdn === false) d.wire(USERS, lb);
	else {
		const cdn = d.add("cdn", 40, 140);
		d.wire(USERS, cdn).wire(cdn, lb);
	}
	for (const s of d.ids("server")) d.wire(lb, s).wire(s, db);
	if (o.cache ?? step >= 2) {
		const cache = d.add("cache", 700, 40);
		for (const s of d.ids("server")) d.wire(s, cache);
	}
	if (o.queue === false) return;
	const queue = d.add("queue", 700, 460);
	for (const s of d.ids("server")) d.wire(s, queue);
	for (let i = 0; i < (o.workers ?? 2); i++) {
		const w = d.add("worker", 920, 240 + i * 120);
		d.wire(queue, w).wire(w, db);
	}
}
/** A última prancha, com cada peça podendo ser deixada de fora (os testes usam isso). */
function capstone(d, o) {
	const lb = d.add("lb", 260, 300);
	const cdn = o.cdn === false ? null : d.add("cdn", 40, 140);
	const ys = [
		200,
		400,
		500,
		100
	];
	for (let i = 1; i < (o.servers ?? 4); i++) d.add("server", 480, ys[i - 1]);
	const cache = o.cache === false ? null : d.add("cache", 700, 40);
	const queue = o.queue === false ? null : d.add("queue", 700, 500);
	const workers = queue ? [
		360,
		440,
		520
	].slice(0, o.workers ?? 2).map((y) => d.add("worker", 920, y)) : [];
	if (cdn) d.wire(USERS, cdn).wire(cdn, lb);
	else d.wire(USERS, lb);
	for (const s of d.ids("server")) {
		d.wire(lb, s).wire(s, "db-1");
		if (cache) d.wire(s, cache);
		if (queue) d.wire(s, queue);
	}
	for (const wk of workers) d.wire(queue, wk).wire(wk, "db-1");
}
function solve(level) {
	const draft = new Draft(level);
	SOLUTIONS[level.id](draft);
	return draft.design;
}
function feed(d, step, o = {}) {
	const spots = [
		[410, 40],
		[410, 220],
		[410, 400],
		[540, 130],
		[540, 310],
		[540, 480]
	];
	const lb = d.add("lb", 230, 300);
	const servers = spots.slice(0, o.servers ?? [
		3,
		5,
		6
	][step - 1]).map(([x, y]) => d.add("server", x, y));
	const db = d.add("db", 700, 150);
	d.wire(USERS, lb);
	for (const s of servers) d.wire(lb, s).wire(s, db);
	if (o.cache ?? step >= 2) {
		const cache = d.add("cache", 700, 40);
		for (const s of servers) d.wire(s, cache);
	}
	const replicas = [260, 370].slice(0, o.replicas ?? (step >= 3 ? 2 : 1)).map((y) => d.add("replica", 700, y));
	for (const r of replicas) {
		d.wire(db, r);
		for (const s of servers) d.wire(s, r);
	}
	if (!(o.queue ?? step >= 2)) return;
	const queue = d.add("queue", 700, 480);
	for (const s of servers) d.wire(s, queue);
	for (const [x, y] of [
		[860, 260],
		[860, 370],
		[860, 480],
		[860, 150]
	].slice(0, o.workers ?? (step >= 3 ? 3 : 2))) {
		const worker = d.add("worker", x, y);
		d.wire(queue, worker).wire(worker, db);
		if (o.backup ?? step >= 3) for (const r of replicas) d.wire(worker, r);
	}
}
// src/online/stats.ts
/** Junta as soluções iguais: o mesmo desenho aparece uma vez, com todo mundo que chegou nele. */
function groupGallery(rows, me) {
	const byPrint = /* @__PURE__ */ new Map();
	for (const r of rows) {
		let entry = byPrint.get(r.fingerprint);
		if (!entry) {
			entry = {
				fingerprint: r.fingerprint,
				cost: r.cost,
				success: r.success,
				p95: r.p95,
				authors: [],
				design: r.design,
				mine: false
			};
			byPrint.set(r.fingerprint, entry);
		}
		if (r.user_id === me) entry.mine = true;
		entry.authors.push({
			name: r.name,
			avatar: r.avatar_url
		});
	}
	return [...byPrint.values()].sort((a, b) => a.cost - b.cost || b.authors.length - a.authors.length);
}
// server/db.ts
/**
* A conexão com o Postgres (o Neon, em produção; um contêiner Docker, no desenvolvimento).
* Uma pool por instância da função: a Vercel reaproveita a instância entre pedidos, e
* `attachDatabasePool` solta as conexões paradas antes de ela dormir.
*/
var pool = null;
/**
* A URL do Neon vem com `sslmode=require`. O `pg` de hoje já trata isso como `verify-full`
* (confere o certificado e o nome do servidor), mas avisa em toda instância que na próxima
* versão maior `require` passa a conferir menos, e a Vercel mostra o aviso como erro. Pedir
* `verify-full` por extenso mantém a conferência de hoje, agora e depois, e cala o aviso.
* URL sem `sslmode` (o Postgres local) e URL que pede a semântica do libpq ficam como estão.
*/
function strictSsl(url) {
	if (/[?&]uselibpqcompat=/.test(url)) return url;
	return url.replace(/([?&]sslmode=)(?:prefer|require|verify-ca)(?=&|$)/, "$1verify-full");
}
function db() {
	if (!pool) {
		const url = process.env.DATABASE_URL;
		if (!url) throw new Error("DATABASE_URL não configurada");
		pool = new pg.Pool({
			connectionString: strictSsl(url),
			max: 5
		});
		attachDatabasePool(pool);
	}
	return pool;
}
// server/auth.ts
/**
* Quem está jogando. O login é com o GitHub, direto, sem serviço no meio: o site manda
* a pessoa pro GitHub, o GitHub devolve um código, o servidor troca o código pelos dados
* públicos dela (id, nome, foto) e guarda numa sessão assinada, num cookie que o
* JavaScript da página não lê. Nada do que o jogador manda no corpo do pedido decide
* quem ele é.
*
* Precisa de GITHUB_CLIENT_ID e GITHUB_CLIENT_SECRET (de um OAuth App do GitHub). A
* chave que assina a sessão sai do segredo: trocar o segredo desloga todo mundo.
*
* Só no desenvolvimento, com DEV_AUTH=1 e fora da Vercel, dá pra dizer quem é pelo
* cabeçalho `x-dev-user`: assim o jogo e os testes rodam sem conta no GitHub.
*/
var DEV = process.env.DEV_AUTH === "1" && !process.env.VERCEL;
/** De onde o jogo pode mandar pedidos que mudam alguma coisa (proteção contra sites forjando pedidos). */
var ORIGINS = (process.env.APP_ORIGINS ?? "https://www.drawntoscale.dev,https://drawntoscale.dev,https://drawn-to-scale.vercel.app").split(",").map((o) => o.trim()).filter(Boolean);
var SESSION = "dts_session";
var PENDING = "dts_login";
/** Quanto a sessão dura. Depois disso, é entrar de novo (um clique, se o GitHub lembrar). */
var SESSION_DAYS = 30;
var json$2 = (body, status = 200, headers = {}) => Response.json(body, {
	status,
	headers: {
		"cache-control": "no-store",
		...headers
	}
});
function keys() {
	const id = process.env.GITHUB_CLIENT_ID?.trim();
	const secret = process.env.GITHUB_CLIENT_SECRET?.trim();
	return id && secret ? {
		id,
		secret
	} : null;
}
var b64 = (data) => Buffer.from(data).toString("base64url");
function signingKey() {
	const k = keys();
	return k ? createHmac("sha256", k.secret).update("drawn-to-scale:sessao").digest() : null;
}
/** `dados.assinatura`, com os dados em JSON. */
function seal(payload, key) {
	const body = b64(JSON.stringify(payload));
	return `${body}.${b64(createHmac("sha256", key).update(body).digest())}`;
}
/** Os dados, se a assinatura confere e o prazo (`exp`, em segundos) não passou. */
function unseal(value, key, now = Date.now()) {
	if (!value) return null;
	const [body, sig, extra] = value.split(".");
	if (!body || !sig || extra !== void 0) return null;
	const want = createHmac("sha256", key).update(body).digest();
	const got = Buffer.from(sig, "base64url");
	if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
	try {
		const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
		return typeof data?.exp === "number" && data.exp * 1e3 > now ? data : null;
	} catch {
		return null;
	}
}
function cookiesOf(req) {
	const out = {};
	for (const part of (req.headers.get("cookie") ?? "").split(";")) {
		const at = part.indexOf("=");
		if (at > 0) out[part.slice(0, at).trim()] = part.slice(at + 1).trim();
	}
	return out;
}
function cookie(req, name, value, maxAge, path = "/") {
	return `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${new URL(req.url).protocol === "https:" ? "; Secure" : ""}`;
}
/** O pedido veio de uma página do próprio jogo? Só conta pra pedidos que mudam algo. */
function sameSite(req) {
	if (req.method === "GET" || req.method === "HEAD") return true;
	const origin = req.headers.get("origin");
	if (!origin) return false;
	return ORIGINS.includes(origin) || !process.env.VERCEL && /^http:\/\/localhost:\d+$/.test(origin);
}
/** O id de quem fez o pedido ("gh:123"), ou `null` se ninguém entrou. */
async function whoIs(req) {
	if (DEV) {
		const id = req.headers.get("x-dev-user")?.trim();
		return id ? id.slice(0, 64) : null;
	}
	const key = signingKey();
	if (!key || !sameSite(req)) return null;
	return unseal(cookiesOf(req)[SESSION], key)?.sub ?? null;
}
/** Garante que quem manda uma solução tem nome na galeria (no login de verdade, ele já tem). */
async function ensureProfile(userId) {
	await db().query("insert into profiles (id, name, avatar_url) values ($1, $2, null) on conflict (id) do nothing", [userId, userId.slice(0, 60)]);
}
/** Pra onde voltar depois de entrar: só um caminho deste site. */
function safeBack(value) {
	if (!value || value.length > 300 || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
	return value;
}
var callbackOf = (req) => `${new URL(req.url).origin}/api/auth/callback`;
/** GET /api/auth/start?back=/…: manda pro GitHub, guardando num cookie como conferir a volta. */
function start(req) {
	const k = keys();
	const key = signingKey();
	if (!k || !key) return json$2({ error: "off" }, 503);
	const state = b64(randomBytes(24));
	const verifier = b64(randomBytes(32));
	const back = safeBack(new URL(req.url).searchParams.get("back"));
	const exp = Math.floor(Date.now() / 1e3) + 600;
	const to = new URL("https://github.com/login/oauth/authorize");
	to.searchParams.set("client_id", k.id);
	to.searchParams.set("redirect_uri", callbackOf(req));
	to.searchParams.set("state", state);
	to.searchParams.set("code_challenge", b64(createHash("sha256").update(verifier).digest()));
	to.searchParams.set("code_challenge_method", "S256");
	to.searchParams.set("allow_signup", "true");
	return new Response(null, {
		status: 302,
		headers: {
			location: to.toString(),
			"cache-control": "no-store",
			"set-cookie": cookie(req, PENDING, seal({
				state,
				verifier,
				back,
				exp
			}, key), 600, "/api/auth")
		}
	});
}
/** Troca o código pelo token e o token pelos dados públicos da pessoa. O token não é guardado. */
async function gitHubUser(code, verifier, redirect) {
	const k = keys();
	if (!k) return null;
	const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
		method: "POST",
		headers: {
			accept: "application/json",
			"content-type": "application/x-www-form-urlencoded"
		},
		body: new URLSearchParams({
			client_id: k.id,
			client_secret: k.secret,
			code,
			code_verifier: verifier,
			redirect_uri: redirect
		})
	});
	const token = await tokenRes.json().catch(() => null);
	if (!token?.access_token) {
		console.error("github token", tokenRes.status, token?.error);
		return null;
	}
	const userRes = await fetch("https://api.github.com/user", { headers: {
		authorization: `Bearer ${token.access_token}`,
		accept: "application/vnd.github+json",
		"user-agent": "drawn-to-scale"
	} });
	const user = await userRes.json().catch(() => null);
	if (!userRes.ok || typeof user?.id !== "number" || typeof user.login !== "string") {
		console.error("github user", userRes.status);
		return null;
	}
	return user;
}
/** O nome e a foto que vão pra galeria. */
function profileFrom(user) {
	const name = (user.name?.trim() || user.login).slice(0, 60);
	const avatar = user.avatar_url?.trim() ?? "";
	return {
		name,
		avatar_url: avatar.startsWith("https://") && avatar.length <= 500 ? avatar : null
	};
}
/** GET /api/auth/callback: a volta do GitHub. Confere, cria a sessão e devolve pro jogo. */
async function callback(req) {
	const key = signingKey();
	if (!key) return json$2({ error: "off" }, 503);
	const url = new URL(req.url);
	const pending = unseal(cookiesOf(req)[PENDING], key);
	const clear = cookie(req, PENDING, "", 0, "/api/auth");
	const back = (to, session) => {
		const headers = new Headers({
			location: to,
			"cache-control": "no-store"
		});
		headers.append("set-cookie", clear);
		if (session) headers.append("set-cookie", session);
		return new Response(null, {
			status: 302,
			headers
		});
	};
	const code = url.searchParams.get("code");
	const state = url.searchParams.get("state");
	if (!pending || !code || !state || state !== pending.state) return back(pending ? safeBack(pending.back) : "/");
	const user = await gitHubUser(code, pending.verifier, callbackOf(req));
	if (!user) return back(safeBack(pending.back));
	const id = `gh:${user.id}`;
	const profile = profileFrom(user);
	await db().query(`insert into profiles (id, name, avatar_url, updated_at) values ($1, $2, $3, now())
     on conflict (id) do update set name = excluded.name, avatar_url = excluded.avatar_url, updated_at = now()`, [
		id,
		profile.name,
		profile.avatar_url
	]);
	const exp = Math.floor(Date.now() / 1e3) + SESSION_DAYS * 86400;
	return back(safeBack(pending.back), cookie(req, SESSION, seal({
		sub: id,
		exp
	}, key), SESSION_DAYS * 86400));
}
/** GET /api/auth/me: quem entrou, com nome e foto, ou `null`. */
async function me(req) {
	const id = await whoIs(req);
	if (!id) return json$2({ player: null });
	const row = (await db().query("select name, avatar_url from profiles where id = $1", [id])).rows[0];
	return json$2({ player: row ? {
		id,
		name: row.name,
		avatar: row.avatar_url
	} : null });
}
/** POST /api/auth/logout: apaga a sessão. */
function logout(req) {
	if (!sameSite(req)) return json$2({ error: "origin" }, 403);
	return json$2({ ok: true }, 200, { "set-cookie": cookie(req, SESSION, "", 0) });
}
/** As rotas de /api/auth/*. `null` se o caminho não é delas. */
async function auth(req, path) {
	if (path === "/api/auth/start") return req.method === "GET" ? start(req) : json$2({ error: "method" }, 405);
	if (path === "/api/auth/callback") return req.method === "GET" ? await callback(req) : json$2({ error: "method" }, 405);
	if (path === "/api/auth/me") return req.method === "GET" ? await me(req) : json$2({ error: "method" }, 405);
	if (path === "/api/auth/logout") return req.method === "POST" ? logout(req) : json$2({ error: "method" }, 405);
	return null;
}
// src/online/donation.ts
var DONATION = {
	brl: {
		presets: [
			5,
			10,
			20
		],
		min: 2,
		max: 1e3
	},
	usd: {
		presets: [
			2,
			5,
			10
		],
		min: 1,
		max: 200
	}
};
Object.keys(DONATION);
var isCurrency = (value) => typeof value === "string" && Object.hasOwn(DONATION, value);
/** O valor é um inteiro dentro dos limites da moeda? */
function validAmount(currency, amount) {
	const { min, max } = DONATION[currency];
	return typeof amount === "number" && Number.isInteger(amount) && amount >= min && amount <= max;
}
// server/donate.ts
/**
* O apoio pelo cartão, sem sair do jogo. O servidor cria uma sessão do Stripe Checkout no
* modo embutido e devolve só o segredo dela; o formulário do cartão é montado pelo Stripe
* dentro de um quadro (iframe) na página. O número do cartão nunca passa por este código.
*
* - POST /api/donate, com `{ currency, amount, locale }`: cria a sessão;
* - GET /api/donate?session=…: diz se a sessão terminou paga. Só serve pra volta de um
*   pagamento que precisou sair da página (o cartão normalmente não precisa).
*
* Sem STRIPE_SECRET_KEY, as duas rotas respondem que o apoio está desligado.
*/
var STRIPE = "https://api.stripe.com/v1/checkout/sessions";
/** A versão da API fica fixa: os nomes dos parâmetros não mudam sozinhos por baixo do jogo. */
var STRIPE_VERSION = "2026-12-16.endive";
/** Quantas sessões o mesmo endereço pode abrir. Quem está doando abre uma ou duas. */
var PER_MINUTE$1 = 5;
var PER_HOUR = 30;
var json$1 = (body, status = 200) => Response.json(body, {
	status,
	headers: { "cache-control": "no-store" }
});
/** Confere o pedido que veio do navegador. Tudo que não for moeda e valor conhecidos é recusado. */
function donationOf(body) {
	if (!body || typeof body !== "object") return null;
	const { currency, amount, locale } = body;
	if (!isCurrency(currency) || !validAmount(currency, amount)) return null;
	return {
		currency,
		amount,
		locale: locale === "en" ? "en" : "pt-BR"
	};
}
/** Os parâmetros da sessão, no formato de formulário que a API do Stripe recebe. */
function sessionParams(donation, origin) {
	const item = "line_items[0]";
	return new URLSearchParams({
		mode: "payment",
		ui_mode: "embedded_page",
		redirect_on_completion: "if_required",
		return_url: `${origin}/?apoio={CHECKOUT_SESSION_ID}`,
		submit_type: "donate",
		locale: donation.locale,
		[`${item}[quantity]`]: "1",
		[`${item}[price_data][currency]`]: donation.currency,
		[`${item}[price_data][unit_amount]`]: String(donation.amount * 100),
		[`${item}[price_data][product_data][name]`]: donation.locale === "en" ? "Support for Drawn to Scale" : "Apoio ao Drawn to Scale"
	});
}
/** O formato dos ids de sessão do Checkout. Só o que tiver essa cara vai pra API do Stripe. */
var isSessionId = (value) => /^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(value);
/**
* A chave do limite de frequência: o endereço de quem pediu, embaralhado. O endereço em
* si não é guardado, e o registro some em uma hora. Na Vercel, `x-forwarded-for` é
* escrito pela plataforma: quem pede não consegue forjar.
*/
function clientKey(req) {
	const ip = req.headers.get("x-real-ip")?.trim() || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "sem-endereco";
	return `doar:${createHash("sha256").update(ip).digest("hex").slice(0, 32)}`;
}
/** Passou do limite? Se não, registra este pedido. Usa a mesma tabela do envio de soluções. */
async function tooMany(key) {
	const pool = db();
	const { minute, hour } = (await pool.query(`select count(*) filter (where at > now() - interval '1 minute')::int as minute, count(*)::int as hour
     from submissions where user_id = $1 and at > now() - interval '1 hour'`, [key])).rows[0];
	if (minute >= PER_MINUTE$1 || hour >= PER_HOUR) return true;
	await pool.query("insert into submissions (user_id) values ($1)", [key]);
	await pool.query("delete from submissions where user_id = $1 and at < now() - interval '1 hour'", [key]);
	return false;
}
async function stripe(key, url, body) {
	const res = await fetch(url, {
		method: body ? "POST" : "GET",
		headers: {
			authorization: `Bearer ${key}`,
			"stripe-version": STRIPE_VERSION
		},
		body
	});
	const data = await res.json().catch(() => null);
	if (!res.ok || !data) {
		const error = data?.error ?? {};
		console.error("stripe", res.status, error.type, error.code, error.message);
		return null;
	}
	return data;
}
async function donate(req, body) {
	const key = process.env.STRIPE_SECRET_KEY;
	if (!key) return json$1({ error: "off" }, 503);
	const donation = donationOf(body);
	if (!donation) return json$1({ error: "amount" }, 400);
	if (await tooMany(clientKey(req))) return json$1({ error: "too-many" }, 429);
	const session = await stripe(key, STRIPE, sessionParams(donation, new URL(req.url).origin));
	if (typeof session?.client_secret !== "string") return json$1({ error: "stripe" }, 502);
	return json$1({ clientSecret: session.client_secret });
}
async function donationStatus(req) {
	const key = process.env.STRIPE_SECRET_KEY;
	if (!key) return json$1({ error: "off" }, 503);
	const id = new URL(req.url).searchParams.get("session") ?? "";
	if (!isSessionId(id)) return json$1({ error: "session" }, 400);
	if (await tooMany(clientKey(req))) return json$1({ error: "too-many" }, 429);
	const session = await stripe(key, `${STRIPE}/${id}`);
	if (!session) return json$1({ error: "stripe" }, 502);
	return json$1({ paid: session.status === "complete" });
}
// server/api.ts
/**
* A API do jogo. Todas as rotas passam por aqui (api/*.js só repassa pra `handle`):
*
* - /api/auth/start, /callback, /me e /logout: o login com o GitHub (server/auth.ts);
* - POST /api/submit: recebe um desenho aprovado, roda o ensaio de novo e guarda a
*   melhor solução de cada jogador em cada prancha;
* - GET /api/level?id=…: a distribuição de custos da prancha e, pra quem já resolveu,
*   a galeria com os desenhos dos outros;
* - GET e PUT /api/save: o progresso de quem entrou;
* - GET /api/profile: as soluções guardadas na conta e onde cada uma está hoje;
* - POST e GET /api/donate: o apoio pelo cartão (server/donate.ts).
*
* O custo e o resultado nunca vêm de fora: o servidor recebe só o desenho e calcula com
* o mesmo motor do jogo. Como o ensaio é determinístico, não tem como inventar.
*/
/** O maior desenho aceito, em bytes de JSON: o maior desenho de verdade tem uns 6 KB. */
var MAX_DESIGN = 5e4;
/** O maior progresso aceito (o banco também confere). */
var MAX_SAVE = 3e5;
/** O pedido de apoio é só moeda, valor e idioma. */
var MAX_DONATION = 500;
/** Quantos envios cada pessoa pode fazer por minuto. Jogando, ninguém chega perto. */
var PER_MINUTE = 10;
/** Quantas soluções a galeria busca por prancha (depois de juntar as iguais, sobram menos). */
var GALLERY = 200;
/** Quantas linhas a classificação do modo avançado mostra. */
var BOARD = 20;
var json = (body, status = 200) => Response.json(body, {
	status,
	headers: { "cache-control": "no-store" }
});
async function handle(req) {
	const path = new URL(req.url).pathname.replace(/\/+$/, "");
	try {
		if (path.startsWith("/api/auth/")) return await auth(req, path) ?? json({ error: "not-found" }, 404);
		if (path === "/api/submit") return req.method === "POST" ? await submit(req) : json({ error: "method" }, 405);
		if (path === "/api/level") return req.method === "GET" ? await level(req) : json({ error: "method" }, 405);
		if (path === "/api/save") {
			if (req.method === "GET") return await readSave(req);
			if (req.method === "PUT") return await writeSave(req);
			return json({ error: "method" }, 405);
		}
		if (path === "/api/profile") return req.method === "GET" ? await profile(req) : json({ error: "method" }, 405);
		if (path === "/api/donate") {
			if (req.method === "GET") return await donationStatus(req);
			if (req.method === "POST") return await donate(req, await bodyOf(req, MAX_DONATION));
			return json({ error: "method" }, 405);
		}
		return json({ error: "not-found" }, 404);
	} catch (err) {
		if (err instanceof BodyError) return json({ error: err.code }, err.status);
		console.error(err);
		return json({ error: "server" }, 500);
	}
}
/** Lê o corpo do pedido com um limite de tamanho. */
async function bodyOf(req, max) {
	const raw = await req.text();
	if (raw.length > max) throw new BodyError("too-big", 413);
	try {
		return JSON.parse(raw);
	} catch {
		throw new BodyError("json", 400);
	}
}
var BodyError = class extends Error {
	code;
	status;
	constructor(code, status) {
		super(code);
		this.code = code;
		this.status = status;
	}
};
async function submit(req) {
	const userId = await whoIs(req);
	if (!userId) return json({ error: "auth" }, 401);
	const pool = db();
	if ((await pool.query("select count(*)::int as n from submissions where user_id = $1 and at > now() - interval '1 minute'", [userId])).rows[0].n >= PER_MINUTE) return json({ error: "too-many" }, 429);
	await pool.query("insert into submissions (user_id) values ($1)", [userId]);
	await pool.query("delete from submissions where user_id = $1 and at < now() - interval '1 hour'", [userId]);
	let body;
	try {
		body = await bodyOf(req, MAX_DESIGN);
	} catch (err) {
		if (err instanceof BodyError) return json({ error: err.code }, err.status);
		throw err;
	}
	if (typeof body?.levelId !== "string") return json({ error: "level" }, 400);
	const score = scoreDesign(body.levelId, body.design);
	if (!score) return json({ error: "invalid" }, 422);
	if (!score.passed) return json({
		saved: false,
		score
	});
	const kept = (await pool.query("select level_version, passed, cost, success, p95, pieces, wires, fingerprint, points from scores where user_id = $1 and level_id = $2", [userId, score.levelId])).rows[0];
	if (kept && kept.level_version === score.version) {
		if (compareScores({
			...kept,
			levelId: score.levelId,
			version: kept.level_version,
			points: fromTenths(kept.points)
		}, score) <= 0) return json({
			saved: false,
			score
		});
	}
	await ensureProfile(userId);
	await pool.query(`insert into scores (user_id, level_id, level_version, passed, cost, success, p95, pieces, wires, fingerprint, design, points, submitted_at)
     values ($1, $2, $3, true, $4, $5, $6, $7, $8, $9, $10, $11, now())
     on conflict (user_id, level_id) do update set
       level_version = excluded.level_version, passed = true, cost = excluded.cost, success = excluded.success,
       p95 = excluded.p95, pieces = excluded.pieces, wires = excluded.wires, fingerprint = excluded.fingerprint,
       design = excluded.design, points = excluded.points, submitted_at = now()`, [
		userId,
		score.levelId,
		score.version,
		score.cost,
		score.success,
		score.p95,
		score.pieces,
		score.wires,
		score.fingerprint,
		JSON.stringify(body.design),
		toTenths(score.points)
	]);
	return json({
		saved: true,
		score
	});
}
async function level(req) {
	const id = new URL(req.url).searchParams.get("id") ?? "";
	if (!SHEETS.some((l) => l.id === id)) return json({ error: "level" }, 400);
	const version = levelVersion(levelById(id));
	const userId = await whoIs(req);
	const pool = db();
	if (levelById(id).kind === "advanced") return json({
		costs: [],
		mine: null,
		gallery: null,
		board: await boardOf(id, version, userId)
	});
	const costs = await pool.query("select cost, count(*)::int as players, max(success)::float8 as best from scores where level_id = $1 and level_version = $2 and passed group by cost order by cost", [id, version]);
	let mine = null;
	if (userId) mine = (await pool.query("select cost from scores where user_id = $1 and level_id = $2 and level_version = $3 and passed", [
		userId,
		id,
		version
	])).rows[0]?.cost ?? null;
	let gallery = null;
	if (userId && mine !== null) gallery = groupGallery((await pool.query(`select s.user_id, s.cost, s.success::float8 as success, s.p95, s.fingerprint, s.design, p.name, p.avatar_url
       from scores s join profiles p on p.id = s.user_id
       where s.level_id = $1 and s.level_version = $2 and s.passed
       order by s.cost, s.p95 nulls last, s.submitted_at
       limit ${GALLERY}`, [id, version])).rows, userId);
	return json({
		costs: costs.rows,
		mine,
		gallery
	});
}
/** A nota vai pro banco em décimos (87,5 → 875), pra ordenar e comparar sem erro de casa decimal. */
var toTenths = (points) => points === null ? null : Math.round(points * 10);
var fromTenths = (tenths) => tenths === null ? null : tenths / 10;
/** A nota da solução de referência de cada prancha avançada, calculada uma vez por instância. */
var references = /* @__PURE__ */ new Map();
function referenceOf(id, version) {
	const key = `${id}@${version}`;
	if (!references.has(key)) {
		let points = null;
		try {
			points = scoreDesign(id, solve(levelById(id)))?.points ?? null;
		} catch {}
		references.set(key, points);
	}
	return references.get(key) ?? null;
}
/** A classificação de uma prancha avançada: as notas, as melhores com nome, e a de quem pergunta. */
async function boardOf(id, version, userId) {
	const pool = db();
	const notes = await pool.query(`select points, count(*)::int as players from scores
     where level_id = $1 and level_version = $2 and passed and points is not null
     group by points order by points desc`, [id, version]);
	const rows = await pool.query(`select s.user_id, s.points, s.cost, s.p95, p.name, p.avatar_url
     from scores s join profiles p on p.id = s.user_id
     where s.level_id = $1 and s.level_version = $2 and s.passed and s.points is not null
     order by s.points desc, s.cost, s.submitted_at
     limit ${BOARD}`, [id, version]);
	let mine = null;
	if (userId) mine = fromTenths((await pool.query("select points from scores where user_id = $1 and level_id = $2 and level_version = $3 and passed", [
		userId,
		id,
		version
	])).rows[0]?.points ?? null);
	const top = rows.rows.map((r) => ({
		name: r.name,
		avatar: r.avatar_url,
		points: r.points / 10,
		cost: r.cost,
		p95: r.p95,
		mine: r.user_id === userId
	}));
	return {
		notes: notes.rows.map((n) => ({
			points: n.points / 10,
			players: n.players
		})),
		top,
		mine,
		reference: referenceOf(id, version)
	};
}
/** GET /api/profile: as soluções guardadas na conta de quem entrou, e onde cada nota está hoje. */
async function profile(req) {
	const userId = await whoIs(req);
	if (!userId) return json({ error: "auth" }, 401);
	const pool = db();
	const rows = await pool.query("select level_id, level_version, cost, success::float8 as success, points from scores where user_id = $1 and passed", [userId]);
	const entries = [];
	for (const r of rows.rows) {
		const level = SHEETS.find((l) => l.id === r.level_id);
		if (!level) continue;
		const stale = levelVersion(level) !== r.level_version;
		let position = null;
		let total = null;
		if (!stale && r.points !== null) {
			const rank = await pool.query(`select count(*)::int as total, (count(*) filter (where points > $3))::int as ahead from scores
         where level_id = $1 and level_version = $2 and passed and points is not null`, [
				r.level_id,
				r.level_version,
				r.points
			]);
			total = rank.rows[0].total;
			position = rank.rows[0].ahead + 1;
		}
		entries.push({
			levelId: r.level_id,
			cost: r.cost,
			success: r.success,
			points: fromTenths(r.points),
			stale,
			position,
			total
		});
	}
	return json({ entries });
}
async function readSave(req) {
	const userId = await whoIs(req);
	if (!userId) return json({ error: "auth" }, 401);
	return json({ data: (await db().query("select data from saves where user_id = $1", [userId])).rows[0]?.data ?? null });
}
async function writeSave(req) {
	const userId = await whoIs(req);
	if (!userId) return json({ error: "auth" }, 401);
	let data;
	try {
		data = await bodyOf(req, MAX_SAVE);
	} catch (err) {
		if (err instanceof BodyError) return json({ error: err.code }, err.status);
		throw err;
	}
	if (!data || typeof data !== "object" || Array.isArray(data)) return json({ error: "save" }, 400);
	await db().query(`insert into saves (user_id, data, updated_at) values ($1, $2, now())
     on conflict (user_id) do update set data = excluded.data, updated_at = now()`, [userId, JSON.stringify(data)]);
	return json({ ok: true });
}
export { handle };
