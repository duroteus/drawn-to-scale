import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { attachDatabasePool } from "@vercel/functions";
import pg from "pg";
import { join } from "node:path";
import "react";
// src/game/levels.ts
/** As entrevistas: casos clássicos de entrevista de projeto de sistemas. */
var CASE_IDS = [
	"encurtador",
	"notificacoes",
	"video",
	"loja",
	"feed",
	"api"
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
/** Cada pessoa consulta a própria encomenda: quase nenhuma consulta se repete. */
var PARCELS = {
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
/**
* A API pública de pagamentos. Quem chama é o aplicativo de outras empresas, e programa insiste:
* por isso as três etapas têm a escolha do que ele faz sem resposta (`retry`), e o desenho
* guardado com ela vale em todas. A folha começa com os usuários e a operadora do cartão, que
* é de fora: com ela na folha, toda cobrança depende dela. As máquinas não mudam de tamanho,
* pelo mesmo motivo da loja.
*
* Com o aplicativo insistindo, quase nada dá erro: o que falta de máquina aparece como demora.
* Por isso as três etapas medem o tempo das consultas.
*
* O requisito de toda cobrança passar pelo parceiro, que a loja tem, aqui não faz falta: o
* servidor sem o fio devolve um erro que o aplicativo não repete (ver `attempt`, no motor), e a
* cobrança que cai nele se perde ali mesmo.
*/
var API = {
	preset: design([p("client", 1, 40, 300), p("partner", 1, 960, 20)], []),
	inventory: {
		limiter: 1,
		lb: 1,
		server: 6,
		cache: 1,
		db: 1,
		replica: 1,
		breaker: 1
	},
	resize: false,
	retry: {
		answer: 5,
		tries: 3,
		pause: 2,
		patience: 20
	}
};
/** Como o aplicativo das lojas insiste na API pública: os textos citam estes números. */
var API_RETRY = API.retry;
/** Na primeira etapa cada consulta é de uma cobrança diferente: o cache não ajuda. */
var LOOKUPS = {
	count: 400,
	skew: 0
};
/** Da segunda em diante o aplicativo da loja confere a mesma cobrança várias vezes, até ela ser aprovada. */
var POLLING = {
	count: 30,
	skew: 1.2
};
/** O movimento da API sobe dos 4 aos 8 s e fica lá até o fim. */
var calls = (before, during, end) => [
	[0, before],
	[4, before],
	[8, during],
	[end, during]
];
/** A loja em laço: o sistema dela manda a mesma cobrança sem parar, tudo do mesmo endereço. */
var loop = (from, end) => [
	[0, 0],
	[from, 0],
	[from + 1, 10],
	[end, 10]
];
/** O que o contrato da API promete: 95% das consultas em até 3 s. */
var QUICK = {
	type: "p95",
	max: 3e3,
	kinds: ["read"]
};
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
	],
	api: [
		{
			...API,
			kind: "case",
			case: "api",
			id: "api-1",
			number: 1,
			seed: 401,
			duration: 26,
			drain: 10,
			traffic: { [USERS$1]: [{
				kind: "read",
				rate: calls(1.25, 2.5, 26),
				keys: LOOKUPS
			}, {
				kind: "write",
				rate: calls(1, 2, 26)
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
			requirements: [
				{
					type: "success",
					min: .99
				},
				QUICK,
				{
					type: "budget",
					max: 560
				}
			]
		},
		{
			...API,
			kind: "case",
			case: "api",
			id: "api-2",
			number: 2,
			seed: 402,
			duration: 26,
			drain: 10,
			traffic: { [USERS$1]: [
				{
					kind: "read",
					rate: calls(1.75, 3.5, 26),
					keys: POLLING
				},
				{
					kind: "write",
					rate: calls(1, 2, 26)
				},
				{
					kind: "write",
					rate: loop(9, 26),
					bot: true
				}
			] },
			events: [],
			phases: [{
				from: 0,
				to: 9,
				tone: "calm"
			}, {
				from: 9,
				to: 26,
				tone: "chaos"
			}],
			requirements: [
				{
					type: "success",
					min: .99
				},
				QUICK,
				{
					type: "budget",
					max: 780
				}
			]
		},
		{
			...API,
			kind: "case",
			case: "api",
			id: "api-3",
			number: 3,
			seed: 403,
			duration: 30,
			drain: 10,
			traffic: { [USERS$1]: [
				{
					kind: "read",
					rate: calls(1.75, 3.5, 30),
					keys: POLLING
				},
				{
					kind: "write",
					rate: calls(1.15, 2.3, 30)
				},
				{
					kind: "write",
					rate: loop(5, 30),
					bot: true
				}
			] },
			events: [{
				at: 12,
				type: "slow",
				target: { id: "partner-1" },
				recoverAfter: 4
			}],
			phases: [
				{
					from: 0,
					to: 12,
					tone: "calm"
				},
				{
					from: 12,
					to: 16,
					tone: "chaos"
				},
				{
					from: 16,
					to: 30,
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
					min: .95,
					kinds: ["write"]
				},
				QUICK,
				{
					type: "budget",
					max: 1030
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
	},
	{
		kind: "advanced",
		id: "rastreio",
		number: 8,
		seed: 931,
		duration: 28,
		drain: 8,
		traffic: { [USERS$1]: [{
			kind: "read",
			rate: [
				[0, 6],
				[6, 6],
				[9, 14],
				[28, 14]
			],
			keys: PARCELS,
			burst: 5
		}, {
			kind: "write",
			rate: [
				[0, 2],
				[6, 2],
				[9, 4],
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
				min: .99
			},
			{
				type: "p95",
				max: 2200
			},
			{
				type: "budget",
				max: 700
			}
		],
		inventory: {
			lb: 1,
			server: 2,
			db: 1,
			replica: 2
		},
		packets: {
			read: {
				mb: .5,
				mem: 5,
				scan: 2.4
			},
			write: {
				mb: 1,
				mem: 5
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
		id: "fechamento",
		number: 9,
		seed: 931,
		duration: 24,
		drain: 10,
		traffic: { [USERS$1]: [{
			kind: "read",
			rate: [
				[0, 0],
				[2, 0],
				[2, 1],
				[6, 1],
				[10, 3],
				[24, 3]
			]
		}, {
			kind: "write",
			rate: [
				[0, 0],
				[2, 0],
				[2, .5],
				[6, .5],
				[10, 2],
				[24, 2]
			]
		}] },
		events: [{
			at: .5,
			type: "crash",
			target: {
				kind: "server",
				pick: "each"
			}
		}],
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
				type: "p95",
				max: 4e3,
				kinds: ["read"]
			},
			{
				type: "budget",
				max: 1100
			}
		],
		inventory: {
			lb: 1,
			server: 3,
			db: 1
		},
		packets: {
			read: {
				mb: 1,
				mem: 1e3,
				scan: 8
			},
			write: {
				mb: 1,
				mem: 50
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
		id: "rotas",
		number: 10,
		seed: 933,
		duration: 7,
		drain: 29,
		traffic: { [USERS$1]: [{
			kind: "job",
			rate: [
				[0, 1.5],
				[4, 1.5],
				[4, 15],
				[7, 15]
			]
		}] },
		events: [],
		phases: [
			{
				from: 0,
				to: 4,
				tone: "calm"
			},
			{
				from: 4,
				to: 7,
				tone: "peak"
			},
			{
				from: 7,
				to: 36,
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
				min: 1
			},
			{
				type: "p95",
				max: 2e3
			},
			{
				type: "budget",
				max: 600
			}
		],
		inventory: {
			lb: 1,
			server: 1,
			worker: 3
		},
		packets: { job: {
			mb: 2,
			mem: 50
		} },
		weights: {
			time: .2,
			cost: .8
		},
		preset: design([
			p("client", 1, 40, 300),
			{
				...p("server", 1, 480, 300, "A"),
				machine: "C2"
			},
			p("queue", 1, 700, 480),
			{
				...p("db", 1, 920, 300),
				machine: "C2"
			}
		], [[USERS$1, "server-1"], ["server-1", "queue-1"]])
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
/** A peça na folha: uma miniatura em pé com o nome embaixo. Ocupa um quadrado grande da malha (5 casas por 5). */
var PIECE = {
	w: 100,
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
* O diagnóstico: por que cada perda aconteceu, e não só em que peça. O laudo conta as perdas
* pela peça onde o pedido morreu, que é o sintoma. A causa pode estar em outro lugar: um
* servidor que recusa porque as vagas dele estão presas esperando o banco não precisa de mais
* servidores, e sim de um banco aliviado.
*/
/**
* O que `node` conhece dos bancos: se está ligado no principal (`primary`), em alguma réplica
* (`copy`) e na réplica que assume o lugar do principal quando ele cai (`heir`). Quem assume é
* a primeira réplica que o banco copia (`standby`), como no motor: com duas réplicas, estar
* ligado só na outra serve pra ler, mas não pra gravar depois da queda.
*/
function dataOf(design, node) {
	const kindOf = (id) => design.nodes.find((n) => n.id === id)?.kind;
	const outs = design.wires.filter((w) => w.from === node.id).map((w) => w.to);
	const copy = design.wires.find((w) => kindOf(w.from) === "db" && kindOf(w.to) === "replica");
	const standby = copy && design.nodes.find((n) => n.id === copy.to);
	return {
		primary: outs.some((id) => kindOf(id) === "db"),
		copy: outs.some((id) => kindOf(id) === "replica"),
		heir: !!standby && outs.includes(standby.id),
		standby
	};
}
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
	if (level.retry) return (called.find((piece) => design.nodes[piece.i].kind === "partner" && piece.share >= reqs.length * HELD) ?? most).i;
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
		c.cores ?? "",
		c.copyAt ?? "",
		c.stranded ?? "",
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
			if (r.ok || last || r.reason === "no-partner") return settle(req, r);
			refused.set(req.id, r);
			if (!packets && r.reason === "overload") enter(mine, rts[r.at]);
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
* Quantos pedidos, em média, podem estar esperando núcleo numa peça que recusa por memória pra
* ainda valer dizer que não é núcleo o que falta. Medido em umas 300 montagens de cada prancha
* avançada: onde a memória enche de pedido parado esperando outra peça (o placar com um só
* buscando a cópia, o fechamento do mês), a média fica abaixo de 0,25; onde enche porque os
* núcleos não dão conta do que chega, passa de 1. No meio ficam as rajadas, em que as duas
* coisas faltam: nelas o laudo continua oferecendo as duas saídas.
*/
var FEW_WAITING = .5;
/**
* Em que fatia das recusas o banco que o servidor chama precisa ter estado sem núcleo livre, e
* com fila, pra valer dizer que era ele quem segurava. Medido nas pranchas avançadas: quando o
* banco não dá conta, fica de 84% pra cima; quando o servidor é que é pequeno pro que precisa
* segurar, de 66% pra baixo.
*/
var DATA_FULL = .8;
/**
* Por que a memória desta peça encheu. Olha o quadro seguinte a cada recusa, que já conta quem
* chegou junto com o pedido recusado.
*
* `cores: 'short'`: entre a primeira e a última recusa chegou mais trabalho do que os núcleos
* da peça dão conta. É isso que enche a memória, com fila ou sem: uma memória pequena demais
* nem deixa a fila se formar (um banco de 2 núcleos e 2 GB recusa o terceiro relatório sem
* ninguém esperando, e mesmo assim não daria conta com memória de sobra). Só no banco e na
* réplica. Medido nas sete pranchas avançadas que já existiam, em 167 bancos assim: trocar
* só a memória melhora o ensaio em 2, e trocar só os núcleos, em 107. No servidor a conta não
* fecha tão bem (só memória melhora 42 de 261, quase tudo em rajada, que mais memória segura
* até os núcleos darem conta): lá o laudo continua oferecendo as duas saídas.
*
* `cores: 'free'`: o trabalho cabia, e quase ninguém lá dentro esperava a vez num núcleo. A
* memória estava tomada por pedidos que esperavam outra peça responder (o servidor, esperando
* o banco) ou que estavam em atendimento (o banco, montando). Mais núcleos não esvaziam nada.
*
* `behind`: era um servidor nessa segunda situação, e o banco ou a réplica que ele chama
* (posição no desenho) estava com todos os núcleos ocupados e com fila. Os pedidos só saem do
* servidor quando o banco responde: quem precisa de conserto é o banco.
*
* `copyAt`: era um servidor nessa segunda situação, e o que os pedidos esperavam era a cópia
* nova num cache (posição no desenho) em que um busca e os outros esperam. Vem no lugar de
* `behind`: o conserto é a memória do servidor, ou trocar a escolha do cache.
*/
function memoryBlame(run, design, level, node) {
	if (!level.packets) return {};
	const { frames } = run;
	const at = [];
	for (const fx of run.fx) {
		if (fx.node !== node || fx.type !== "reject") continue;
		const frame = Math.min(frames.count - 1, Math.floor(fx.t / frames.dt) + 1) * frames.n;
		if (frames.up[frame + node] !== 2) at.push(frame);
	}
	if (!at.length) return {};
	const piece = design.nodes[node];
	if (work(run, design, level.packets, node, at.map((frame) => frame / frames.n * frames.dt)) > 1) return piece.kind === "server" ? {} : { cores: "short" };
	if (at.reduce((sum, frame) => sum + frames.queue[frame + node], 0) >= at.length * FEW_WAITING) return {};
	if (piece.kind !== "server") return { cores: "free" };
	let behind;
	let most = 0;
	let inData = 0;
	let copyAt;
	let parked = 0;
	design.wires.forEach((w) => {
		if (w.from !== piece.id) return;
		const i = design.nodes.findIndex((n) => n.id === w.to);
		const called = design.nodes[i];
		if (called.kind === "cache" && chosen(called, "refill") === "one") {
			const held = at.reduce((sum, frame) => sum + frames.queue[frame + i], 0);
			if (at.filter((frame) => frames.queue[frame + i] > 0).length >= at.length * DATA_FULL && held > parked) [copyAt, parked] = [i, held];
			return;
		}
		if (called.kind !== "db" && called.kind !== "replica") return;
		const { slots } = specOf(called, level.packets);
		const full = at.filter((frame) => frames.up[frame + i] !== 0 && frames.busy[frame + i] >= slots && frames.queue[frame + i] > 0).length;
		inData = Math.max(inData, at.reduce((sum, frame) => sum + frames.busy[frame + i] + frames.queue[frame + i], 0));
		if (full > most) [behind, most] = [i, full];
	});
	if (copyAt !== void 0 && parked > inData) return {
		cores: "free",
		copyAt
	};
	return most >= at.length * DATA_FULL ? {
		cores: "free",
		behind
	} : { cores: "free" };
}
/** O intervalo mínimo, em ms, em que se mede se o trabalho que chega cabe nos núcleos. */
var WORK_SPAN = 2e3;
/**
* O trabalho que chegou na peça entre a primeira e a última recusa, dividido pelo que os
* núcleos dela dão conta nesse intervalo. Acima de 1, nem com memória de sobra ela atenderia
* tudo: faltam núcleos também.
*/
function work(run, design, packets, node, refusals) {
	const piece = design.nodes[node];
	let [from, to] = [Math.min(...refusals), Math.max(...refusals)];
	if (to - from < WORK_SPAN) [from, to] = [(from + to - WORK_SPAN) / 2, (from + to + WORK_SPAN) / 2];
	let ms = 0;
	for (const hop of run.hops) {
		if (hop.dir !== 1 || hop.shape === "aux" || hop.t1 < from || hop.t1 > to || design.wires[hop.wire].to !== piece.id) continue;
		ms += workMs(piece.kind, hop.kind, packets);
	}
	return ms / (specOf(piece, packets).slots * (to - from));
}
/**
* Os pedidos perdidos na queda de um servidor foram todos mandados depois que dava pra saber
* dela? Então nenhum estava lá dentro, nem a caminho: quem manda só conhecia esse servidor.
*/
function strandedAt(run, design, node, reqs) {
	if (design.nodes[node].kind !== "server" || !reqs.length) return false;
	const falls = run.events.flatMap((e) => e.code === "crash" && e.node === node ? [e.t] : []);
	if (!falls.length) return false;
	return reqs.every((r) => {
		const fell = falls.findLast((t) => t <= r.t0);
		return fell !== void 0 && r.t0 >= fell + TIMING.detect;
	});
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
		if (c.reason === "down" && strandedAt(run, design, c.node, members.get(c) ?? [])) c.stranded = true;
		if (level.retry && (c.reason === "timeout" || c.reason === "no-answer")) {
			const insists = design.nodes.some((n) => n.kind === "client" && chosen(n, "retry") !== "never");
			c.after = (c.reason === "timeout" ? level.retry.patience : level.retry.answer) * 1e3;
			if (c.reason === "no-answer") c.tries = insists ? level.retry.tries : 1;
		}
		if (level.retry && !level.packets && (c.reason === "overload" || c.reason === "breaker-open" || c.reason === "breaker-timeout")) c.tries = design.nodes.some((n) => n.kind === "client" && chosen(n, "retry") !== "never") ? level.retry.tries : 1;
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
		if (c.reason === "memory") {
			Object.assign(c, memoryBlame(run, design, level, c.node));
			if (c.copyAt !== void 0) delete c.spare;
		}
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
	"feed-3": { cost: 1490 },
	"api-1": {
		cost: 540,
		success: .99
	},
	"api-2": {
		cost: 760,
		success: .99
	},
	"api-3": {
		cost: 1010,
		success: .99
	}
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
	rastreio: (d) => {
		const server = d.add("server", 480, 300);
		const db = d.add("db", 920, 200);
		const replica = d.add("replica", 920, 420);
		d.machine(server, "G2").machine(db, "C4").machine(replica, "C2");
		d.wire(USERS, server).wire(server, db).wire(db, replica).wire(server, replica);
	},
	fechamento: (d) => {
		const lb = d.add("lb", 260, 300);
		const db = d.add("db", 920, 300);
		d.machine(db, "G4").wire(USERS, lb);
		for (const y of [180, 420]) {
			const s = d.add("server", 480, y);
			d.machine(s, "G4").wire(lb, s).wire(s, db);
		}
	},
	rotas: (d) => {
		d.machine("server-1", "C4");
		for (const y of [140, 460]) {
			const w = d.add("worker", 920, y);
			d.machine(w, "C2").wire("queue-1", w).wire(w, "db-1");
		}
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
	"feed-3": (d) => feed(d, 3),
	"api-1": (d) => api(d, 1),
	"api-2": (d) => api(d, 2),
	"api-3": (d) => api(d, 3)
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
function api(d, step, o = {}) {
	const OPERATOR = "partner-1";
	const spots = [
		[430, 60],
		[430, 240],
		[430, 420],
		[560, 150],
		[560, 330],
		[560, 480]
	];
	const lb = d.add("lb", 300, 300);
	const servers = spots.slice(0, o.servers ?? [
		3,
		4,
		6
	][step - 1]).map(([x, y]) => d.add("server", x, y));
	const db = d.add("db", 760, 340);
	let entry = USERS;
	if (o.limiter ?? step >= 2) {
		const limiter = d.add("limiter", 170, 300);
		d.wire(entry, limiter);
		entry = limiter;
	}
	d.wire(entry, lb);
	let pay = OPERATOR;
	if (o.breaker ?? step >= 3) {
		pay = d.add("breaker", 760, 20);
		d.wire(pay, OPERATOR);
	}
	for (const s of servers) d.wire(lb, s).wire(s, db).wire(s, pay);
	if (o.cache ?? step >= 2) {
		const cache = d.add("cache", 760, 180);
		for (const s of servers) d.wire(s, cache);
	}
	if (o.replica) {
		const replica = d.add("replica", 900, 440);
		d.wire(db, replica);
		for (const s of servers) d.wire(s, replica);
	}
	const retry = o.retry ?? (step >= 3 ? "wait" : "now");
	if (retry !== "now") d.choose(USERS, "retry", retry);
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
function db$2() {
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
	await db$2().query("insert into profiles (id, name, avatar_url) values ($1, $2, null) on conflict (id) do nothing", [userId, userId.slice(0, 60)]);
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
	await db$2().query(`insert into profiles (id, name, avatar_url, updated_at) values ($1, $2, $3, now())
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
	const row = (await db$2().query("select name, avatar_url from profiles where id = $1", [id])).rows[0];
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
/**
* O endereço de uma folha. As etapas de uma entrevista dividem um só, o da entrevista:
* elas continuam o mesmo desenho, então não faz sentido chegar direto no meio.
*/
function pathOf(level) {
	return "/p/" + (level.kind === "case" ? level.case : level.id);
}
SHEETS.filter((l) => l.kind !== "case" || l.id === CASES[l.case][0].id);
// src/state/store.ts
function createStore(initial) {
	let state = initial;
	const subs = /* @__PURE__ */ new Set();
	return {
		get: () => state,
		set(next) {
			const value = typeof next === "function" ? next(state) : next;
			if (Object.is(value, state)) return;
			state = value;
			for (const fn of subs) fn();
		},
		subscribe(fn) {
			subs.add(fn);
			return () => {
				subs.delete(fn);
			};
		}
	};
}
// src/i18n/provider.ts
/**
* A máscara de nomes: as peças do jogo com o nome que cada serviço tem num provedor de
* nuvem. Só o nome muda. O desenho, as regras e os números são os mesmos, e os textos das
* pranchas continuam falando do conceito ("o servidor", "a fila").
*
* Os nomes saem da tabela de equivalências do Google Cloud (AWS, Azure e Google lado a lado),
* conferida em dezembro de 2026. Duas escolhas fora dela: o cache da Azure leva o nome novo
* (o Azure Cache for Redis está sendo aposentado em favor do Azure Managed Redis), e o
* limitador é o firewall de aplicação de cada um, que é onde se limita pedido por endereço.
* Worker, disjuntor e parceiro não são um serviço de prateleira: ficam com o nome do jogo.
*
* A máscara só vale no modo avançado. Nas pranchas do projeto e nas entrevistas a pessoa
* ainda está aprendendo o que cada peça faz, e lá os nomes são sempre os do jogo.
*/
var PROVIDERS = [
	"aws",
	"gcp",
	"azure"
];
var PROVIDER_NAME = {
	aws: "AWS",
	gcp: "Google Cloud",
	azure: "Azure"
};
var replica = (of) => ({
	label: {
		pt: `Réplica ${of}`,
		en: `${of} replica`
	},
	name: {
		pt: `Réplica de leitura do ${of}`,
		en: `${of} read replica`
	},
	whole: true
});
var ALIASES = {
	aws: {
		cdn: {
			label: "CloudFront",
			name: "Amazon CloudFront"
		},
		lb: {
			label: "ELB",
			name: "Elastic Load Balancing"
		},
		server: {
			label: "EC2",
			name: "Amazon EC2"
		},
		cache: {
			label: "ElastiCache",
			name: "Amazon ElastiCache"
		},
		db: {
			label: "RDS",
			name: "Amazon RDS"
		},
		replica: replica("RDS"),
		queue: {
			label: "SQS",
			name: "Amazon SQS"
		},
		limiter: {
			label: "WAF",
			name: "AWS WAF"
		}
	},
	gcp: {
		cdn: {
			label: "Cloud CDN",
			name: "Cloud CDN"
		},
		lb: {
			label: "Load Balancing",
			name: "Cloud Load Balancing"
		},
		server: {
			label: "Compute Engine",
			name: "Compute Engine"
		},
		cache: {
			label: "Memorystore",
			name: "Memorystore"
		},
		db: {
			label: "Cloud SQL",
			name: "Cloud SQL"
		},
		replica: replica("Cloud SQL"),
		queue: {
			label: "Cloud Tasks",
			name: "Cloud Tasks"
		},
		limiter: {
			label: "Cloud Armor",
			name: "Google Cloud Armor"
		}
	},
	azure: {
		cdn: {
			label: "Front Door",
			name: "Azure Front Door"
		},
		lb: {
			label: "Load Balancer",
			name: "Azure Load Balancer"
		},
		server: {
			label: "Azure VM",
			name: "Azure Virtual Machines"
		},
		cache: {
			label: "Managed Redis",
			name: "Azure Managed Redis"
		},
		db: {
			label: "Azure SQL",
			name: "Azure SQL Database"
		},
		replica: replica("Azure SQL"),
		queue: {
			label: "Service Bus",
			name: "Azure Service Bus"
		},
		limiter: {
			label: "Azure WAF",
			name: "Azure WAF"
		}
	}
};
var KEY = "prancheta:provider";
var known = (v) => PROVIDERS.find((p) => p === v) ?? null;
function saved() {
	try {
		return known(localStorage.getItem(KEY));
	} catch {
		return null;
	}
}
saved();
/** O provedor que está valendo agora: o escolhido, se a folha aberta aceita a máscara. */
var provider = createStore(null);
var say = (text, locale) => typeof text === "string" ? text : text[locale];
/** O nome que a peça tem no provedor escolhido, ou `null` se ela fica com o nome do jogo. */
function aliasOf(kind, locale, chosen = provider.get()) {
	const alias = chosen && ALIASES[chosen][kind];
	return alias ? {
		label: say(alias.label, locale),
		name: say(alias.name, locale),
		whole: alias.whole === true
	} : null;
}
/** As peças de um idioma, com o nome trocado na hora da leitura: quem lê não precisa saber da máscara. */
function masked(plain, locale) {
	const out = {};
	for (const kind of Object.keys(plain)) {
		const text = plain[kind];
		out[kind] = {
			...text,
			get label() {
				return aliasOf(kind, locale)?.label ?? text.label;
			},
			get name() {
				return aliasOf(kind, locale)?.name ?? text.name;
			}
		};
	}
	return out;
}
// src/i18n/shared.ts
/** O que os idiomas têm em comum: como arredondar um número não muda com a língua. */
var cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
/**
* Quanto tempo uma tarefa prende a vaga de um worker, nas pranchas de tamanho fixo: o trabalho
* em si, mais buscar a tarefa na fila e gravar o resultado no banco. É por este número que se
* conta quantas tarefas por segundo um worker dá conta, e não só pelo tempo de trabalho.
* Arredondado pra baixo, de meio em meio segundo, pra caber numa frase ("uns 3,5 s").
*/
var WORKER_TASK_MS = Math.floor((SPECS.worker.jobMs + hopMs("queue", "worker") + 2 * hopMs("worker", "db") + SPECS.db.writeMs) / 500) * 500;
/**
* Quanto tempo um pedido prende a vaga de um servidor, nas pranchas de tamanho fixo, quando
* ninguém faz ele esperar: a parte do servidor, a ida e a volta de cada chamada e o trabalho de
* quem ele chama. A consulta vai ao banco. A cobrança passa antes pelo serviço de fora.
*/
var SLOT_MS = {
	read: SPECS.server.work + 2 * hopMs("server", "db") + SPECS.db.readMs,
	charge: SPECS.server.work + 2 * hopMs("server", "partner") + SPECS.partner.work + 2 * hopMs("server", "db") + SPECS.db.writeMs
};
/**
* O banco já divide as leituras com uma réplica? Precisa de uma réplica copiando dele e de
* alguma peça ligada nos dois. Quando sim, a dica não sugere o que já está feito.
*/
function sharesReads(design, db) {
	const kindOf = (id) => design.nodes.find((n) => n.id === id)?.kind;
	const callers = (id) => design.wires.filter((w) => w.to === id).map((w) => w.from);
	const mine = callers(db.id);
	return design.wires.filter((w) => w.from === db.id && kindOf(w.to) === "replica").map((w) => w.to).some((replica) => callers(replica).some((from) => from !== db.id && mine.includes(from)));
}
/**
* `node` já tem a ajuda de uma peça do tipo `kind`? A CDN e o limitador ficam na entrada, na
* frente de todo mundo. O cache e a fila ajudam quem está ligado neles: um banco só tem a ajuda
* do cache se todo servidor que chama ele tiver um. A réplica divide leituras com o banco dela.
*/
function helped(design, node, kind) {
	const kindOf = (id) => design.nodes.find((n) => n.id === id)?.kind;
	if (kind === "cdn" || kind === "limiter") return design.wires.some((w) => kindOf(w.to) === kind);
	if (kind === "replica") return node.kind === "replica" || sharesReads(design, node);
	if (kind !== "cache" && kind !== "queue") return false;
	const servers = node.kind === "server" ? [node.id] : design.wires.filter((w) => w.to === node.id && kindOf(w.from) === "server").map((w) => w.from);
	return servers.length > 0 && servers.every((id) => design.wires.some((w) => w.from === id && kindOf(w.to) === kind));
}
/**
* Vale sugerir a peça `kind` pra aliviar `node`? Se ela já está ligada, não. No projeto da
* padaria, vale mesmo que ela só apareça mais adiante. No modo avançado cada prancha é um
* desafio solto: o que ela não tem não ajuda em nada.
*/
var worth = (kind, node, design, scope) => !helped(design, node, kind) && (!scope.machines || scope.has(kind) === "here");
/** Uma fatia que não é a maior só vale a saída dela se não for pequena: aliviar 1 pedido em cada 10 não muda o ensaio. */
var WORTH_RELIEVING = .25;
/** A peça que tira este tipo de pedido de cima do banco, se a prancha tem uma pra pôr e ela ainda não está ajudando. */
function remedyFor(kind, node, design, scope) {
	const free = (piece) => scope.has(piece) === "here" && scope.room(piece);
	if (kind === "bot") return free("limiter") && !helped(design, node, "limiter") ? "limiter" : void 0;
	if (kind === "repeat") return free("cache") && !helped(design, node, "cache") ? "cache" : void 0;
	if (kind === "unique" && free("replica")) return helped(design, node, "replica") ? "another-replica" : "replica";
}
/**
* O que alivia o banco `node`, escolhido pelo que mais chegou nele enquanto estava cheio
* (`load`, do maior pro menor): robô pede limitador, leitura repetida pede cache, leitura
* nova pede réplica. Se a saída da maior fatia não serve aqui, vale a da seguinte.
*/
function reliefFor(load, node, design, scope) {
	for (const [i, part] of load.parts.entries()) {
		if (i > 0 && part.count < load.of * WORTH_RELIEVING) return void 0;
		const remedy = remedyFor(part.kind, node, design, scope);
		if (remedy) return {
			...part,
			of: load.of,
			remedy
		};
	}
}
/** De cada 10 pedidos, quantos são `count` em `of`. Nunca 0: se a fatia existe, é pelo menos 1. */
var inTen = (count, of) => Math.min(10, Math.max(1, Math.round(10 * count / of)));
/** "1 pedido", "3 pedidos" */
function count(n, one, many) {
	return `${n} ${n === 1 ? one : many}`;
}
/** A chave de um par de tipos de peça, igual nos dois sentidos. */
var pairKey = (a, b) => [a, b].sort().join("+");
/** "Servidor" + "A" → "Servidor A". Peça sem marca fica só com o nome do tipo. */
function namer(pieces) {
	return (piece) => piece.tag ? `${pieces[piece.kind].label} ${piece.tag}` : pieces[piece.kind].label;
}
function createFormat({ tag, money, and, serialComma = false }) {
	const one = new Intl.NumberFormat(tag, { maximumFractionDigits: 1 });
	const two = new Intl.NumberFormat(tag, { maximumFractionDigits: 2 });
	const fixed = new Intl.NumberFormat(tag, {
		minimumFractionDigits: 1,
		maximumFractionDigits: 1,
		useGrouping: false
	});
	return {
		money: (value) => money(one.format(value)),
		seconds: (ms) => `${two.format(ms / 1e3)} s`,
		clockTime: (ms) => `${fixed.format(Math.floor(ms / 100) / 10)} s`,
		rate: (value) => Number.isNaN(value) ? "—" : `${one.format(Math.floor(value * 1e3 + 1e-9) / 10)}%`,
		number: (value) => one.format(value),
		list(items) {
			if (items.length <= 1) return items.join("");
			return `${items.slice(0, -1).join(", ")}${serialComma && items.length > 2 ? "," : ""} ${and} ${items[items.length - 1]}`;
		}
	};
}
/** O valor medido de um requisito, no mesmo formato do alvo. */
function requirementValue(format, type, value) {
	if (Number.isNaN(value)) return "—";
	switch (type) {
		case "success":
		case "fresh":
		case "jobs":
		case "partner": return format.rate(value);
		case "p95": return format.seconds(Math.ceil(value / 100 - 1e-9) * 100);
		case "budget": return format.money(value);
	}
}
// src/i18n/en.ts
/**
* Inglês. Mesma estrutura de `pt.ts`, seção por seção, pra dar pra comparar lado a lado.
*
* Vocabulário fixo, pra a tradução não variar de uma tela pra outra:
*   prancha, folha → sheet      peça → part           ligar, fio → connect, wire
*   ensaio → test               laudo → report        pedido → request
*   consulta → lookup           compra → order        nota fiscal → invoice
*   vaga → slot                 fila de espera → waiting line (a peça "Fila" é Queue)
*   recusar → refuse            cair → go down        projeto (o desenho) → design
*
* A padaria ganha nome em inglês (PãoJá vira BreadNow); a dona continua sendo a Marta. A moeda vira "$".
*/
/** 1st, 2nd, 3rd, 4th… 11th, 12th, 13th, 21st. */
function ordinal(n) {
	const tens = n % 100;
	return `${n}${tens >= 11 && tens <= 13 ? "th" : [
		"th",
		"st",
		"nd",
		"rd"
	][n % 10] ?? "th"}`;
}
var format$1 = createFormat({
	tag: "en-US",
	money: (amount) => `$${amount}`,
	and: "and",
	serialComma: true
});
var { money: money$1, seconds: seconds$1, rate: rate$1 } = format$1;
var { server: server$1, db: db$1, cache: cache$1, queue: queue$1, worker: worker$1, lb: lb$1, limiter: limiter$1, breaker: breaker$1, partner: partner$1 } = SPECS;
/** 2500 → "2.5 seconds" · 1000 → "1 second" */
function secs$1(ms) {
	const s = ms / 1e3;
	return `${format$1.number(s)} ${s === 1 ? "second" : "seconds"}`;
}
var plain$1 = {
	client: {
		label: "Users",
		name: "Users",
		does: "The ones making the requests. They only know one address.",
		facts: () => [`They give up if the reply takes longer than ${seconds$1(TIMING.patience)}`]
	},
	cdn: {
		label: "CDN",
		name: "CDN",
		does: "Sits between the users and the system. Keeps a copy of the photos and passes everything else on to the origin.",
		facts: () => ["Answers a repeated photo without touching the servers", "The first time a photo is asked for, it fetches it from the origin"]
	},
	lb: {
		label: "Balancer",
		name: "Load balancer",
		does: "Takes the requests and rotates them among the servers connected to it.",
		facts: () => [`Takes ${seconds$1(TIMING.detect)} to notice a server went down`, "After that, it stops sending requests to it"]
	},
	server: {
		label: "Server",
		name: "Server",
		does: "Takes the request, does its part and fetches the data from another part. It doesn't keep anything.",
		facts: (s) => [
			`Handles ${s.slots} requests at a time`,
			`${s.queue} more wait in line, the rest are refused`,
			"Its slot stays busy while it waits for the database"
		]
	},
	cache: {
		label: "Cache",
		name: "Cache",
		does: "Fast memory next to the server. Answers right away anything that was asked before.",
		facts: () => [`Keeps the ${cache$1.cap} most recent items`, "Starts empty and fills up with use"]
	},
	db: {
		label: "Database",
		name: "Database",
		does: "Keeps the data. Every read and every write ends up here.",
		facts: (s) => [`Handles ${s.slots} operations at a time`, `A read takes ${seconds$1(db$1.readMs)}, a write takes ${seconds$1(db$1.writeMs)}`]
	},
	replica: {
		label: "Replica",
		name: "Replica",
		does: "A copy of the primary database. Shares the reads with it and takes over if it goes down.",
		facts: (s) => [
			"Only has the data if the primary database is connected to it",
			`Handles ${s.slots} reads at a time`,
			`Takes ${seconds$1(TIMING.failover)} to take over the writes`
		]
	},
	queue: {
		label: "Queue",
		name: "Queue",
		does: "Holds tasks for later. The server drops the task off and lets the customer go right away.",
		facts: () => [`Holds up to ${queue$1.cap} tasks`, "Only drains if a worker is pulling from it"]
	},
	worker: {
		label: "Worker",
		name: "Worker",
		does: "Pulls tasks from the queue and processes them at its own pace. When done, it saves the result to the database.",
		facts: () => [`Processes ${worker$1.slots} tasks at a time`, `Each task takes about ${seconds$1(WORKER_TASK_MS)}, counting the write to the database`]
	},
	limiter: {
		label: "Limiter",
		name: "Rate limiter",
		does: "Sits at the entrance and counts the requests from each address. Whoever sends too many gets an error right there, before reaching the servers.",
		facts: () => [`Lets ${limiter$1.cap} requests per second through from each address`, "A real customer sends few and always gets through"]
	},
	breaker: {
		label: "Breaker",
		name: "Circuit breaker",
		does: "Sits between the server and an outside service. Like a fuse-box breaker, it trips when the service starts failing, so the server's slots are not held up.",
		facts: () => [],
		states: {
			closed: {
				name: "Closed",
				does: `calls go through. It waits ${seconds$1(RESILIENCE.wait)} for each answer.`
			},
			open: {
				name: "Open",
				does: `after ${breaker$1.cap} failures in a row, it trips: errors right away for ${seconds$1(RESILIENCE.open)}.`
			},
			half: {
				name: "Half-open",
				does: "then one request goes through as a test. If it works, it closes. If not, it opens again."
			}
		},
		statesNote: "As in electricity: a closed circuit lets current through, an open one cuts it."
	},
	partner: {
		label: "Partner",
		name: "Partner",
		does: "A service run by another company, which the server calls before saving the order. It is not yours: you can not remove it or resize it.",
		facts: () => [`Answers in ${seconds$1(partner$1.work)} when it is well`, `When it stalls, it takes ${seconds$1(RESILIENCE.stall)}`]
	}
};
/** Com uma máscara de provedor escolhida, o nome de cada peça é o do serviço (ver provider.ts). */
var pieces$1 = masked(plain$1, "en");
var name$1 = namer(pieces$1);
/** "Server A" dispensa artigo; peça sem marca leva: "the Queue". */
var the$1 = (p) => {
	if (p.tag) return name$1(p);
	const alias = aliasOf(p.kind, "en");
	return alias && !alias.whole ? `the ${name$1(p)} ${p.kind === "cdn" ? plain$1.cdn.label : plain$1[p.kind].label.toLowerCase()}` : `the ${name$1(p)}`;
};
/** "The Queue" */
var The$1 = (p) => cap(the$1(p));
/** Só os usuários são plural. */
var many = (p) => p.kind === "client";
var NOT_DB$1 = "Users don't reach the database directly. The server is the one that reads and writes.";
var LB_ONLY$1 = "The load balancer only spreads requests across servers.";
var CDN_ONLY$1 = "The CDN only passes requests on to a server or a load balancer.";
var CACHE_ALONE$1 = "The cache doesn't fetch from the database on its own. The server checks the cache and, if it isn't there, goes to the database.";
/** Só os pares em que a explicação ensina alguma coisa. Os outros ganham a frase genérica. */
var whyNot$1 = {
	[pairKey("client", "db")]: NOT_DB$1,
	[pairKey("client", "replica")]: NOT_DB$1,
	[pairKey("client", "cache")]: "Users don't check the cache directly. The server does.",
	[pairKey("client", "queue")]: "Users don't write to the queue. The server takes the request and leaves the task there.",
	[pairKey("client", "worker")]: "Users don't talk to the worker. It only pulls tasks from the queue.",
	[pairKey("lb", "db")]: LB_ONLY$1,
	[pairKey("lb", "replica")]: LB_ONLY$1,
	[pairKey("lb", "cache")]: LB_ONLY$1,
	[pairKey("lb", "queue")]: LB_ONLY$1,
	[pairKey("lb", "worker")]: LB_ONLY$1,
	[pairKey("lb", "lb")]: "One load balancer behind another doesn't help here.",
	[pairKey("cdn", "db")]: CDN_ONLY$1,
	[pairKey("cdn", "replica")]: CDN_ONLY$1,
	[pairKey("cdn", "cache")]: CDN_ONLY$1,
	[pairKey("cdn", "queue")]: CDN_ONLY$1,
	[pairKey("cdn", "worker")]: CDN_ONLY$1,
	[pairKey("server", "server")]: "Servers don't call each other. To split the requests, put a load balancer in front of them.",
	[pairKey("server", "worker")]: "The server doesn't call the worker. It leaves the task in the queue and the worker pulls it from there.",
	[pairKey("cache", "db")]: CACHE_ALONE$1,
	[pairKey("cache", "replica")]: CACHE_ALONE$1,
	[pairKey("db", "db")]: "Two primary databases don't share data. To have a copy, use a replica.",
	[pairKey("db", "queue")]: "The queue hands tasks to the workers. The worker is the one that writes to the database.",
	[pairKey("replica", "replica")]: "A replica copies from the primary database, not from another replica.",
	[pairKey("client", "breaker")]: "The breaker does not serve users. It sits between the server and the outside service.",
	[pairKey("client", "partner")]: "Users do not talk to the partner. The server is the one that calls it.",
	[pairKey("lb", "breaker")]: LB_ONLY$1,
	[pairKey("lb", "partner")]: LB_ONLY$1,
	[pairKey("breaker", "db")]: "The breaker protects the call to the outside service, not the database."
};
function refusal$1(why) {
	switch (why.code) {
		case "self": return "A part can't connect to itself.";
		case "missing": return "Part not found.";
		case "pair": return whyNot$1[pairKey(why.a, why.b)] ?? `${pieces$1[why.a].label} and ${pieces$1[why.b].label} don't connect.`;
		case "duplicate": return "These parts are already connected.";
		case "replica-fed": return "This replica already copies from another database.";
		case "worker-fed": return "This worker already pulls tasks from another queue.";
	}
}
function event$1(ev, design, { phases, requests }) {
	const at = (i) => design.nodes[i];
	switch (ev.code) {
		case "phase": return phases[ev.index] ? `${phases[ev.index]}.` : "";
		case "first-ok": return "The first reply made it back to the users.";
		case "crash": return `${The$1(at(ev.node))} went down.`;
		case "recover": return `${The$1(at(ev.node))} is back up.`;
		case "fault": return `${The$1(at(ev.node))} got a broken release: it stays up but answers with an error right away. Nobody noticed.`;
		case "fixed": return `${The$1(at(ev.node))} is back on the good release.`;
		case "slow":
			if (ev.factor) return `${The$1(at(ev.node))} got ${format$1.number(ev.factor)} times slower. It still answers, but each ${requests.read.one} takes long.`;
			return `${The$1(at(ev.node))} got slow: it still answers, but takes ${seconds$1(RESILIENCE.stall)}.`;
		case "fast": return `${The$1(at(ev.node))} is answering at its normal speed again.`;
		case "tripped": return `${The$1(at(ev.node))} opened: ${the$1(at(ev.of))} is not answering in time, so it started refusing right away and the server slots stay free.`;
		case "reset": return `${The$1(at(ev.node))} closed again: the test request came back fine.`;
		case "limiting": return `${The$1(at(ev.node))} started cutting the bot's excess.`;
		case "lured": return `${The$1(at(ev.node))} is sending extra requests to ${the$1(at(ev.to))}: a server that returns errors right away has few requests in progress and looks like the freest one.`;
		case "resend": return "With no answer, the app sent a request again. The old one is still in there.";
		case "flood": return `Of the last ${ev.of} requests that reached ${the$1(at(ev.node))}, ${ev.again} were repeats.`;
		case "refill": {
			const expired = `A copy in ${the$1(at(ev.node))} expired`;
			if (ev.how === "all") return `${expired}, and ${ev.others + 1} requests went to the database for it.`;
			return `${expired}. One request fetched a new one, ${ev.others === 1 ? "another" : ev.others} ${ev.how === "one" ? "waited" : "got the old one"}.`;
		}
		case "detected": {
			const node = at(ev.node);
			if (ev.by.length === 1) return `${The$1(at(ev.by[0]))} noticed ${the$1(node)} was down and stopped sending requests there.`;
			return `Its neighbors noticed ${the$1(node)} was down and stopped sending requests there.`;
		}
		case "promoted": return `${The$1(at(ev.node))} took over from the primary database and started accepting ${requests.write.many}.`;
		case "cache-warm": return at(ev.node).kind === "cdn" ? `${The$1(at(ev.node))} now holds the ${requests.static.many}: more than half of them never reach the servers.` : `${The$1(at(ev.node))} warmed up: more than half of the ${requests.read.many} never reach the database.`;
		case "backlog": {
			const node = at(ev.node);
			return design.wires.some((w) => w.from === node.id) ? `${The$1(node)} is holding the tasks while the workers get through them.` : `${The$1(node)} is piling up tasks and has no worker to pull them.`;
		}
		case "drained": return `${The$1(at(ev.node))} is empty: the workers got through everything.`;
		case "traffic-end": return "The traffic is over. Waiting for the last replies.";
		case "fail": return failure$1(ev, design);
	}
}
function failure$1(ev, design) {
	const node = design.nodes[ev.node];
	const N = The$1(node);
	switch (ev.reason) {
		case "no-entry": return "The requests have nowhere to go: the users aren't connected to anything.";
		case "no-db": return `${N} got the request but has no database to ask.`;
		case "overload":
			if (node.kind === "server") return `${N} is full: ${specOf(node).slots} slots busy and the waiting line full. It started refusing requests.`;
			return `${N} is full: more is coming in than it can answer. It started refusing.`;
		case "memory": return `${N} ran out of memory for one more request: the ones inside it take up the rest. It started refusing.`;
		case "fault": return `${N} is broken: it answers with an error right away.`;
		case "limited": return `${N} cut a request: too many came from the same address.`;
		case "breaker-open": return `${N} is open: it refuses right away, without calling the outside service.`;
		case "breaker-timeout": return `${N} gave up waiting for the outside service.`;
		case "no-partner": return node.kind === "breaker" ? `${N} is not connected to any outside service.` : `${N} needs the outside service to save and is not connected to it.`;
		case "down": return `Requests are still arriving at ${the$1(node)}, which is down. Those are lost.`;
		case "db-down": return `${N} lost its database: the one it was connected to went down.`;
		case "lb-empty": return `${N} has no server connected to pass the requests on to.`;
		case "lb-no-healthy": return `${N} has no server left that is up.`;
		case "cdn-no-origin": return `${N} has nowhere to fetch from: it needs a connection to a server or a load balancer.`;
		case "replica-empty": return `${N} doesn't have the data: it gets no copy from any database.`;
		case "replica-readonly": return `${N} only accepts reads.`;
		case "queue-full": return `${N} filled up and started refusing tasks.`;
		case "timeout": return `A user gave up waiting. The longest wait was at ${the$1(node)}.`;
		case "no-answer": return `The app gave up on a request nobody answered in time. The longest wait was at ${the$1(node)}.`;
		case "worker-no-db": return `${N} finished a task and has no database to save the result to.`;
		case "no-handler":
		case "job-stuck": return `${N} couldn't handle it.`;
	}
}
function cause$1(c, design, words) {
	const node = design.nodes[c.node];
	const N = The$1(node);
	const one = c.count === 1;
	const requests = count(c.count, "request", "requests");
	const invoices = count(c.count, words.job.one, words.job.many);
	switch (c.reason) {
		case "no-entry": return `${requests} had nowhere to go: the users aren't connected to any part.`;
		case "no-db": return `${N} got ${requests} with no database to ask.`;
		case "overload":
			if (c.tries !== void 0 && c.tries > 1) {
				const lost = `${cap(requests)} ${one ? "was" : "were"} lost at ${the$1(node)}: the app tried again, and on the last attempt `;
				if (node.kind !== "server") return `${lost}more was still coming in than it could answer.`;
				return c.behind === void 0 ? `${lost}its slots were busy and the waiting line full.` : `${lost}its slots were held waiting for ${the$1(design.nodes[c.behind])}.`;
			}
			if (node.kind === "server") return c.behind === void 0 ? `${N} refused ${requests}: slots busy and the waiting line full.` : `${N} refused ${requests}: its slots were held waiting for ${the$1(design.nodes[c.behind])}.`;
			return `${N} refused ${count(c.count, "operation", "operations")}: more came in than it could answer.`;
		case "memory":
			if (c.copyAt !== void 0) return `${N} refused ${requests}: its memory was taken by requests waiting for the new copy from ${the$1(design.nodes[c.copyAt])}.`;
			return c.behind === void 0 ? `${N} refused ${requests}: ${one ? "it" : "they"} did not fit in its memory.` : `${N} refused ${requests}: its memory was taken by requests waiting for ${the$1(design.nodes[c.behind])}.`;
		case "fault": return `${N} answered ${requests} with an error: it was on the broken release.`;
		case "limited": return `${N} cut ${requests}: too many came from the same address.`;
		case "breaker-open":
		case "breaker-timeout": {
			const open = c.reason === "breaker-open";
			if (c.tries !== void 0 && c.tries > 1) {
				const lost = `${cap(count(c.count, words.write.one, words.write.many))} ${one ? "was" : "were"} lost at ${the$1(node)}: the app tried again, and on the last attempt `;
				return open ? `${lost}it was still open.` : `${lost}it gave up waiting for the outside service.`;
			}
			return open ? `${N} refused ${requests} right away: it was open, protecting the servers.` : `${N} gave up waiting for the outside service on ${requests}.`;
		}
		case "no-partner": return `${N} had no way to call the outside service for ${requests}.`;
		case "down": return `${requests} ${one ? "was" : "were"} sent to ${the$1(node)} after it went down.`;
		case "db-down": return `${N} had no database for ${c.job ? invoices : requests}: the one it was connected to went down.`;
		case "lb-empty": return `${N} got ${requests} with no server to pass ${one ? "it" : "them"} on to.`;
		case "lb-no-healthy": return `${N} had no server up for ${requests}.`;
		case "cdn-no-origin": return `${N} had nowhere to fetch from for ${requests}: it needs a connection to a server or a load balancer.`;
		case "replica-empty": return `${N} answered ${count(c.count, words.read.one, words.read.many)} with an error: it gets no copy from any database.`;
		case "replica-readonly": return `${N} refused ${count(c.count, "write", "writes")}: it only accepts reads.`;
		case "queue-full": return `${N} refused ${count(c.count, "task", "tasks")} because it was full.`;
		case "timeout": return `${count(c.count, "user", "users")} gave up after ${seconds$1(c.after ?? TIMING.patience)}. The longest wait was at ${the$1(node)}.`;
		case "no-answer": {
			const { after = TIMING.patience, tries = 1 } = c;
			return `${requests} got no answer ${tries === 1 ? `within ${seconds$1(after)}, and the app didn't try again` : `after ${tries} attempts`}. The longest wait was at ${the$1(node)}.`;
		}
		case "old": return `${N} served ${count(c.count, words.read.one, words.read.many)} from an expired copy.`;
		case "late": {
			const w = c.req.kinds?.length === 1 ? words[c.req.kinds[0]] : {
				one: "reply",
				many: "replies"
			};
			return `${count(c.count, w.one, w.many)} took more than ${seconds$1(c.req.max)}. The longest wait was at ${the$1(node)}.`;
		}
		case "worker-no-db": return `${N} processed ${invoices} and had no database to save the result to.`;
		case "job-stuck": return node.kind === "queue" ? `${invoices} ${one ? "was" : "were"} left in ${the$1(node)}, never processed by the end.` : `${invoices} ${one ? "was" : "were"} still at ${the$1(node)} when the test ended.`;
		case "no-handler": return `${N} couldn't handle ${requests}.`;
	}
}
function mark$1(c) {
	switch (c.reason) {
		case "no-entry": return "not connected";
		case "no-db": return "no database";
		case "overload": return c.tries !== void 0 && c.tries > 1 ? `${c.count} lost here` : `refused ${c.count}`;
		case "memory": return `out of memory: ${c.count}`;
		case "fault": return `broken: ${c.count} errors`;
		case "limited": return `cut ${c.count}`;
		case "breaker-open": return c.tries !== void 0 && c.tries > 1 ? `${c.count} lost here` : `open: refused ${c.count}`;
		case "breaker-timeout": return `${c.count} unanswered`;
		case "no-partner": return "no outside service";
		case "down": return `${c.count} lost while down`;
		case "db-down": return "lost its database";
		case "lb-empty": return "no servers";
		case "lb-no-healthy": return "nobody up";
		case "cdn-no-origin": return "no origin";
		case "replica-empty": return "no copy of the data";
		case "replica-readonly": return "read-only";
		case "queue-full": return `full: refused ${c.count}`;
		case "timeout": return `${c.count} gave up here`;
		case "no-answer": return `${c.count} got no answer`;
		case "old": return count(c.count, "expired copy", "expired copies");
		case "late": return `${c.count} ${c.count === 1 ? "was" : "were"} slow here`;
		case "worker-no-db": return "nowhere to save";
		case "job-stuck": return `${c.count} stuck here`;
		case "no-handler": return "can't handle this";
	}
}
var beside$1 = (c, design) => c.spare === void 0 ? "" : ` Meanwhile, ${the$1(design.nodes[c.spare])} had a free core.`;
function repeated$1(c, design) {
	if (!c.waste) return "";
	const { kind, count: n, of } = c.waste;
	const out = ` Of everything that reached ${the$1(design.nodes[c.node])} (${count(of, "request", "requests")}), `;
	if (kind === "again") return `${out}${count(n, "was a repeated attempt", "were repeated attempts")}: the app sends it again, and the one it gave up on is still in line.`;
	return `${out}${n} asked for what another one was already fetching.`;
}
/** The names of the cache choice, as shown on screen: the report quotes one of them. */
var REFILL_NAMES$1 = {
	all: "Everyone fetches it",
	one: "One fetches it, the others wait",
	stale: "One fetches it, the others get the old one"
};
var awaitsCopy$1 = (node) => node.kind === "cache" && chosen(node, "refill") !== "all";
var AWAITING$1 = " They were held in the cache, waiting for the new copy one of them went to fetch from the database.";
function explain$1(c, design, scope) {
	const base = explainPiece$1(c, design, scope);
	if (c.behind === void 0) return base;
	const other = design.nodes[c.behind];
	const slot = `a slot on ${the$1(design.nodes[c.node])}`;
	if (other.kind === "partner") return `${base} Meanwhile, ${the$1(other)} was slow, taking ${secs$1(RESILIENCE.stall)} to answer: each request that depends on it holds ${slot} all that time.`;
	if (c.reason === "memory") return `${base} Meanwhile, ${the$1(other)} had every core busy and a line waiting: each request keeps taking memory on ${the$1(design.nodes[c.node])} until ${the$1(other)} answers.`;
	return `${base} Meanwhile, ${the$1(other)} had every slot busy: each request holds ${slot} until ${the$1(other)} answers.`;
}
/**
* Memory filled up with no line for a core: says what was taking it. Only the server waits for
* another part; in the database, whatever is inside without waiting for a core is being handled.
*/
function heldNotQueued$1(c, node) {
	if (c.cores === "short") return ` At those moments more work was arriving than the cores of ${the$1(node)} can handle: requests piled up inside until no more fit.`;
	if (c.copyAt !== void 0) return ` At those moments hardly anyone was waiting for a core: the requests filling the memory were waiting for the new copy one of them went to fetch from the database. Until it arrives, each one keeps taking up the memory of ${the$1(node)}.`;
	if (c.cores !== "free" || c.behind !== void 0) return "";
	return ` At those moments hardly anyone was waiting for a core: the requests filling the memory ${node.kind === "server" ? "were already being handled, or were waiting for another part to answer" : "were already being handled"}.`;
}
/**
* Where to find more memory: the next machine up in the same family and, without paying for
* cores, one from another family with the same cores. Only says what the catalogue has for
* this part's machine. Comes with its punctuation, to follow "needs more memory, not more cores".
*/
function roomier$1(node) {
	const mine = machineOf(node);
	const others = Object.values(MACHINES).filter((m) => m.gb > mine.gb);
	const up = others.some((m) => m.family === mine.family) ? ["one size up"] : [];
	const across = others.some((m) => m.vcpu === mine.vcpu) ? ["a machine from another family with the same cores and more memory"] : [];
	const where = [...up, ...across].join(", or ");
	return where ? `: ${where}` : ", and this is already the machine with the most memory in the catalogue";
}
/** What happened at the part of the cause, without looking at its neighbors. */
function explainPiece$1(c, design, scope) {
	const node = design.nodes[c.node];
	switch (c.reason) {
		case "no-entry": return "Every request leaves the users through a wire. With no wire coming out of them, the request is lost before it reaches any part.";
		case "no-db": return "To read or save data, the server needs a database connected to it. Without one, it answers with an error right away.";
		case "overload": {
			const spec = specOf(node);
			if (!Number.isFinite(spec.slots) || !spec.queue) return "More came in than the part can handle at once. Anything over the limit is refused right away.";
			const what = node.kind === "server" ? "requests" : "operations";
			return `${The$1(node)} handles ${spec.slots} ${what} at a time and keeps ${spec.queue} more in the waiting line. Anything that arrives with all of that taken is refused right away.`;
		}
		case "memory": return `${The$1(node)} has ${format$1.number(machineOf(node).gb)} GB of memory, and each request takes a piece of it while it is inside, waiting or being handled. When the next one doesn't fit, it is refused right away.${heldNotQueued$1(c, node)}${beside$1(c, design)}${repeated$1(c, design)}`;
		case "fault": return `A broken release was published on ${the$1(node)}: while it is there, everything that arrives comes back with an error right away. The part stays up and answers fast, so its neighbors notice nothing and keep sending requests.`;
		case "limited": return `The limiter counts the requests from each address: past ${SPECS.limiter.cap} per second, it cuts the rest right away. That is how it holds back a bot without getting in the way of people using the site normally.`;
		case "breaker-open": return `The breaker opens after ${SPECS.breaker.cap} failures in a row from the outside service. Open, it refuses right away without calling the service: the request fails, but fast, and the server isn't left stuck waiting. After ${secs$1(RESILIENCE.open)} it goes half-open: it lets a single request through, to test whether the service is back.`;
		case "breaker-timeout": return `The breaker waits ${secs$1(RESILIENCE.wait)} for the outside service and gives up. These are the requests it still let through: after ${SPECS.breaker.cap} in a row, it opens.`;
		case "no-partner": return node.kind === "breaker" ? "The breaker sits between the server and the outside service. With no wire to the service, it has nobody to pass the request on to." : "On this sheet, saving depends on an outside service. With no wire from the server to it (directly or through a breaker), the write comes back with an error.";
		case "down":
			if (c.stranded) return `${The$1(node)} went down. While it was out, whoever sends the requests had no other server to send them to: they kept going to ${the$1(node)}, and were lost.`;
			return `When a part goes down, whatever was inside it is lost. And its neighbors take ${secs$1(TIMING.detect)} to notice: until then, they keep sending requests to it.`;
		case "db-down": {
			const data = dataOf(design, node);
			const stranger = data.standby && !data.heir ? data.standby : null;
			if (node.kind === "worker") {
				if (!data.primary && data.copy) return `The worker only finishes a task when it saves the result to the database, and ${the$1(node)} is connected to the replica alone. The replica only accepts writes after it takes over as the main database.`;
				const tries = `The worker only finishes a task when it saves the result to the database. With the database down, it tries ${TIMING.attempts} times and gives up.`;
				return stranger ? `${tries} ${The$1(stranger)} takes over as the main database, but ${the$1(node)} isn't connected to it.` : tries;
			}
			if (!data.primary) return `Writes only go in through the main database, and ${the$1(node)} is connected to the replica alone. The replica answers reads, but it doesn't accept writes.`;
			if (data.heir) return `Once ${the$1(node)} notices the database is down, reads go to the replica. Writes only come back when the replica takes over as the main database, ${secs$1(TIMING.failover)} after the crash. In that gap, every write comes back with an error.`;
			if (stranger) return `When the database goes down, ${the$1(stranger)} takes over as the main one, and ${the$1(node)} isn't connected to it: it has nowhere to write.`;
			return `Once ${the$1(node)} notices the database is down, it has no other one to use: it answers with an error right away, until the database comes back.`;
		}
		case "lb-empty": return "The load balancer doesn't answer anything on its own: it only passes requests on to the servers connected to it. With no server, every request comes back with an error.";
		case "lb-no-healthy": return "Every server connected to the load balancer was down at the same time. With none up, it refuses whatever arrives until one of them comes back.";
		case "cdn-no-origin": return "The CDN only keeps files. Anything it hasn't kept yet, and every request that isn't a file, it fetches from the origin: a server or a load balancer connected to it. With no origin up, the request comes back with an error.";
		case "replica-empty": return "The replica is a copy: the data arrives through the wire coming from the main database. Without that wire it is empty, and every read comes back with an error.";
		case "replica-readonly": return "The replica only answers reads. Writes belong to the main database, unless it goes down and the replica takes over.";
		case "queue-full": return `The queue holds up to ${queue$1.cap} tasks. When they arrive faster than the workers pull them, the queue fills up and refuses the ones that follow.`;
		case "timeout":
		case "no-answer": {
			const { after = TIMING.patience } = c;
			const wait = c.reason === "timeout" ? `Each user waits ${secs$1(after)} for the answer and gives up.` : `The app waits ${secs$1(after)} on each attempt.`;
			const waited = c.after === void 0 || c.tries === 1 ? " No part refused these requests: they were left waiting, and this is where they spent the most time." : " Nobody refused the last attempt: it was left waiting. Adding them all up, this is where the request spent the most time.";
			return `${wait}${c.waste ? "" : waited}${awaitsCopy$1(node) ? AWAITING$1 : ""}${beside$1(c, design)}${repeated$1(c, design)}`;
		}
		case "old": return "When the copy expires, one request goes to fetch the new one, and until it is ready the others get the old one. The longer the database takes to build it, the more people get an expired copy.";
		case "late": {
			const out = `The requests were served, but the reply took longer than the ${seconds$1(c.req.max)} the sheet asks for, and this is where they spent the most time.`;
			if (awaitsCopy$1(node)) return `${out}${AWAITING$1}`;
			if (c.waste) return `${out}${beside$1(c, design)}${repeated$1(c, design)}`;
			if (scope.machines && usesMachine(node.kind)) {
				const { vcpu } = machineOf(node);
				return `${out} ${vcpu === 1 ? "It is a single core, handling one request at a time: with it busy" : `There are ${vcpu} cores, each handling one request at a time: with all of them busy`}, whatever arrives has to wait.${beside$1(c, design)}`;
			}
			const { slots } = specOf(node);
			return Number.isFinite(slots) ? `${out} ${The$1(node)} handles ${slots} at a time: with the slots taken, whatever arrives has to wait.` : out;
		}
		case "worker-no-db": return `The worker only finishes a task when it saves the result to a database. With no database connected to it, it tries ${TIMING.attempts} times and gives up: the work is lost.`;
		case "job-stuck":
			if (node.kind !== "queue") return "The task was accepted, but it was still being processed when the test ended. More work came in than could be finished in time.";
			return design.wires.some((w) => w.from === node.id) ? `Tasks came into the queue faster than the workers could handle. ${scope.machines ? "Each worker processes one task per core at a time" : `Each worker does ${worker$1.slots} at a time and takes about ${secs$1(WORKER_TASK_MS)} on each, counting the write to the database`}: whatever was left in the queue when the test ended was never processed.` : "The queue only holds the tasks: the workers connected to it do the processing. With no worker, the tasks sit there until the end.";
		case "no-handler": return "This part doesn't know what to do with this kind of request.";
	}
}
function missing$1(items, scope) {
	const kinds = (reach) => items.filter((item) => item !== "resize" && scope.has(item) === reach);
	const names = (list) => cap(format$1.list(list.map((kind) => the$1({
		kind,
		tag: ""
	}))));
	const later = kinds("later");
	const never = kinds("never");
	const size = items.includes("resize") ? scope.has("resize") : "here";
	const out = [];
	if (later.length) {
		const one = later.length === 1;
		out.push(`${names(later)} ${one ? "isn't" : "aren't"} on this sheet. Later in the game you'll find situations where you can use ${one ? "this part" : "these parts"}.`);
	}
	if (never.length) out.push(`${names(never)} ${never.length === 1 ? "isn't" : "aren't"} among this sheet's parts.`);
	if (size === "later") out.push("Changing the machine size comes in later in the game.");
	if (size === "never") out.push("On this sheet you can't change the machine size.");
	return out.join(" ");
}
var SHARE_LOAD$1 = "This machine is already bought and can't be swapped. To avoid it, split its requests with more servers behind a load balancer, or with bigger ones.";
/**
* The server calls, with no breaker in between, an outside service that gets slow in the test, on a
* sheet where the app tries again. The wait then spreads out: what was left for later comes back once
* the service has recovered, and the per-request count of who was holding finds nobody. The drawing
* shows what that count cannot see, and the advice names the part.
*/
function outsideDirectly$1(node, design, scope) {
	const direct = design.wires.some((w) => w.from === node.id && design.nodes.find((n) => n.id === w.to)?.kind === "partner");
	if (scope.tries === void 0 || !scope.stalls || !direct) return "";
	return " And here the server calls the outside service directly, and it gets slow in the test: a breaker between the two gives up early and hands the slot back.";
}
function relieveServer$1(node, design, scope) {
	const needs = node.locked ? ["lb"] : ["resize", "lb"];
	const less = [];
	const guard = outsideDirectly$1(node, design, scope);
	if (guard) needs.push("breaker");
	if (scope.sends("read") && worth("cache", node, design, scope)) {
		needs.push("cache");
		less.push("a cache answers repeated reads without going to the database");
	}
	if (scope.sends("static") && worth("cdn", node, design, scope)) {
		needs.push("cdn");
		less.push("a CDN delivers the files without going through the server");
	}
	if (scope.sends("job") && worth("queue", node, design, scope)) {
		needs.push("queue", "worker");
		less.push("a queue with workers takes the heavy tasks out of it");
	}
	if (scope.flooded && worth("limiter", node, design, scope)) {
		needs.push("limiter");
		less.push("a limiter cuts the excess requests from a single address before they reach it");
	}
	if (!node.locked && scope.has("resize") !== "here" && !scope.room("server")) {
		const stuck = "There is no way to add slots: every server on this sheet is already in the drawing.";
		return {
			fix: `${less.length ? `${stuck} To avoid it, take work off the server: ${format$1.list(less)}.` : `${stuck} Look at what is holding its slots: a request waiting for another part to answer keeps the slot the whole time.`}${guard}`,
			needs: needs.filter((n) => n !== "resize" && n !== "lb")
		};
	}
	const more = node.locked ? SHARE_LOAD$1 : `To avoid it, give the server more ${scope.machines ? "cores" : "slots"}: a bigger machine, or more servers behind a load balancer.`;
	return {
		fix: `${less.length ? `${more} Taking work off the server helps too: ${format$1.list(less)}.` : more}${guard}`,
		needs
	};
}
function fewerReads$1(node, design, scope) {
	if (!scope.sends("read")) return {
		ways: [],
		needs: []
	};
	const useful = [["cache", "a cache answers repeated reads without reaching it"], ["replica", "a replica shares the reads with the main database"]].filter(([kind]) => worth(kind, node, design, scope));
	if (helped(design, node, "replica") && scope.room("replica")) useful.push(["replica", "one more replica takes part of the reads"]);
	return {
		ways: useful.map(([, way]) => way),
		needs: useful.map(([kind]) => kind)
	};
}
/** The full database, and the way out picked by what reached it the most: the share, and the part that takes it away. */
function relieveData$1(load, node, design, scope) {
	const pick = reliefFor(load, node, design, scope);
	if (!pick) return null;
	const tenth = inTen(pick.count, pick.of);
	const share = `Of what ${the$1(node)} received at that time, ${tenth === 10 ? "nearly all requests" : `${tenth} in every 10 requests`}`;
	const bigger = !node.locked && scope.has("resize") === "here" ? ` A bigger machine for ${the$1(node)} also gives it more slots.` : "";
	const fresh = `${share} were new reads, which nobody had made before: a stored answer is no use for them.`;
	switch (pick.remedy) {
		case "limiter": return {
			fix: `${share} came from a bot. To avoid it, a limiter cuts the excess requests from a single address before they reach the servers.`,
			needs: ["limiter"]
		};
		case "cache": return {
			fix: `${share} were reads someone had already made before. To avoid it, a cache keeps the answer and serves those reads without reaching ${the$1(node)}.${bigger}`,
			needs: ["cache"]
		};
		case "replica": return {
			fix: `${fresh} To avoid it, a replica shares the reads with the main database.${bigger}`,
			needs: ["replica"]
		};
		case "another-replica": return {
			fix: `${fresh} To avoid it, one more replica takes part of the reads.${bigger}`,
			needs: ["replica"]
		};
	}
}
function repeatLess$1({ kind, short }, node, design) {
	const more = short ? " Even so, this part will need more cores: it couldn't keep up without the repeats either." : "";
	if (kind === "again") return `To avoid it, the app has to retry less: click the users to choose what it does when it gets no answer.${more || " More cores without that only serve more repeats."}`;
	return helped(design, node, "cache") ? `To avoid it, only one request needs to go to the database: click the cache to choose who fetches the new copy when the old one expires.${more}` : `To avoid it, a cache keeps what the database built and hands the same copy to everyone, instead of building it again for each request.${more}`;
}
/** The breaker cut on a sheet where the app can try again: then the loss has a way out, and which one depends on what the app is doing. */
function tryLater$1(design, scope) {
	if (!scope.tries) return null;
	const how = chosen(design.nodes.find((n) => n.kind === "client") ?? {}, "retry");
	const wave = "The postponed attempts come back together when the breaker closes: the servers need headroom for that wave.";
	if (how === "never") return `The app showed the error and did not try again. To avoid it, click the users and choose to try again after a pause: one of the attempts may arrive with the breaker already closed. ${wave}`;
	if (how === "now") return `The app tried again right away, and the ${scope.tries} attempts ran out before the breaker closed again. To avoid it, click the users and choose to wait between one attempt and the next. ${wave}`;
	return `It can't go to zero: even with the pauses, the ${scope.tries} attempts of these requests ran out before the breaker closed again.`;
}
function advise$1(c, design, scope) {
	const node = design.nodes[c.node];
	if (c.behind !== void 0) {
		const other = advise$1({
			reason: "overload",
			node: c.behind,
			count: c.count,
			job: false,
			...c.load ? { load: c.load } : {}
		}, design, scope);
		return c.reason === "memory" ? {
			...other,
			fix: `${other.fix} If the refusals go on after that, it is the memory of ${the$1(node)} that is too small for what arrives.`
		} : other;
	}
	const say = (fix, needs = []) => ({
		fix,
		note: missing$1(needs, scope)
	});
	const unavoidable = "It can't go to zero: a crash always takes whatever was inside the part.";
	if (c.waste) return say(repeatLess$1(c.waste, node, design), c.waste.kind === "same" ? ["cache"] : []);
	if (c.spare !== void 0) {
		const split = "To avoid it, use the room there already is before adding another machine: how much each server gets depends on how the load balancer splits the requests.";
		return say(node.locked ? split : `${split} If that isn't enough, this server needs more cores.`);
	}
	switch (c.reason) {
		case "no-entry": return say("To avoid it, pull a wire from the users to the part that will take the requests.");
		case "no-db": return say("To avoid it, pull a wire from the server to a database.", ["db"]);
		case "old": return say("To reduce it, the new copy has to be ready sooner: with more cores, the database builds it without leaving it in line. The other way out is to click the cache and make the others wait: no answer comes from an expired copy, but the wait costs time and server memory.");
		case "overload":
		case "timeout":
		case "no-answer":
		case "late":
			if (awaitsCopy$1(node)) {
				const sooner = "To avoid it, the new copy has to be ready sooner: with more cores, the database builds it without leaving it in line.";
				return say(chosen(node, "refill") === "stale" ? sooner : `${sooner} The other way out is to click the cache and let the others get the old one meanwhile.`);
			}
			if (c.reason === "no-answer" && c.tries === 1 && node.kind === "db") return say("To avoid it, one attempt isn't enough: whoever arrives while the database is slow gets no answer. Click the users to choose what the app does then.");
			if (node.kind === "server") {
				const { fix, needs } = relieveServer$1(node, design, scope);
				return say(fix, needs);
			}
			if (node.kind === "db" || node.kind === "replica") {
				const relief = c.load && relieveData$1(c.load, node, design, scope);
				if (relief) return say(relief.fix, relief.needs);
				const { ways, needs } = fewerReads$1(node, design, scope);
				return say(`To avoid it, take load off the database: ${format$1.list([`a bigger machine has more ${scope.machines ? "cores" : "slots"}`, ...ways])}.`, ["resize", ...needs]);
			}
			if (node.kind === "partner") return say("The outside service isn't yours: you can't make it faster. A breaker between the server and it gives up early and, after a few failures, stops calling: the error comes fast and the servers stay free for everything else.", ["breaker"]);
			return say(`To avoid it, this part of the design needs less waiting: more ${scope.machines ? "cores" : "slots"}, or fewer requests reaching it.`);
		case "memory": {
			const more = machineOf(node).family === "memory" ? "more memory (a bigger machine)" : "more memory (a bigger machine, or one from the Memory family)";
			if (node.kind === "server") {
				if (node.locked) return say(SHARE_LOAD$1, ["lb"]);
				if (c.cores === "free") {
					const fix = `To avoid it, the server needs more memory, not more cores${roomier$1(node)}.`;
					const swap = c.copyAt === void 0 ? "" : ` Or click the cache and choose "${REFILL_NAMES$1.stale}": then nobody waits, and what you pay with is expired answers.`;
					return scope.room("server") ? say(`${fix} More servers sharing the requests with it behind a load balancer help too.${swap}`, ["lb"]) : say(`${fix}${swap}`);
				}
				return say(`To avoid it, the server needs ${more}, more cores, so that requests leave before it fills up, or more servers sharing the requests with it behind a load balancer.`, ["lb"]);
			}
			const { ways, needs } = fewerReads$1(node, design, scope);
			const piece = the$1({
				kind: node.kind,
				tag: ""
			}).toLowerCase();
			const fewer = ways.length ? ` Fewer reads reaching it help too: ${format$1.list(ways)}.` : "";
			if (c.cores === "short") return say(`To avoid it, ${piece} needs more cores, so that requests leave before memory fills up: a bigger machine brings both. More memory alone trades the refusals for waiting.${fewer}`, needs);
			if (c.cores === "free") return say(`To avoid it, ${piece} needs more memory, not more cores${roomier$1(node)}.${fewer}`, needs);
			return say(`To avoid it, ${piece} needs ${more} or a shorter wait inside it: ${format$1.list(["more cores answer faster", ...ways])}.`, needs);
		}
		case "fault": return say(`It can't go to zero: while the fault lasts, whatever reaches ${the$1(node)} comes back with an error. Its share can get smaller: with more servers behind the load balancer, each one gets less. And the algorithm matters: on "least connections", a server that fails fast always looks free and ends up getting more.`, ["lb"]);
		case "limited": return say("Here the cut is the fix itself: it is the limiter doing its job. It would only be a problem if it cut real people.");
		case "breaker-open": {
			const later = tryLater$1(design, scope);
			if (later) return say(`While the outside service is slow, whatever depends on it fails: the breaker trades a long wait for a fast error. ${later}`);
			return say("It can't go to zero: while the outside service is slow, whatever depends on it fails. The breaker trades a long wait for a fast error, and that is what keeps the rest of the site standing.");
		}
		case "breaker-timeout": {
			const later = tryLater$1(design, scope);
			if (later) return say(`These are the requests the breaker lets through to notice the slowness and, later, to test whether the service is back. ${later}`);
			return say("It can't go to zero: these are the requests the breaker has to let through to notice the slowness and, later, to test whether the service is back.");
		}
		case "no-partner": return node.kind === "breaker" ? say("To avoid it, pull a wire from the breaker to the outside service.", ["partner"]) : say("To avoid it, connect the server to the outside service: directly, or through a breaker.", ["partner"]);
		case "down":
			if (c.stranded) return say("To avoid it, put more servers behind a load balancer: when one goes down, the load balancer notices and sends the requests to the others.", ["lb"]);
			if (node.kind === "server") return say(`${unavoidable} It can get smaller: with more servers behind a load balancer, each one carries fewer requests, and the others keep answering.`, ["lb"]);
			if (node.kind === "db" && sharesReads(design, node)) return say(`${unavoidable} The replica connected to the database and to the servers already shrinks the loss: reads are shared between the two, so fewer requests were in the main database when it went down.`);
			if (node.kind === "db") return say(`${unavoidable} It can get smaller: with a replica connected to the database and to the servers, reads are shared between the two, so fewer requests are in the main database when it goes down.`, ["replica"]);
			return say(`${unavoidable} What shrinks the loss is another part of the same kind sharing the work with it.`);
		case "db-down": {
			const data = dataOf(design, node);
			const stranger = data.standby && !data.heir ? data.standby : null;
			if (node.kind === "worker") {
				if (!data.primary && data.copy) return say(`To avoid it, connect ${the$1(node)} to the main database too: that is where the worker writes while it is up.`, ["db"]);
				if (data.heir) return say("It can't go to zero with these parts: the switch takes that long. Connected to the replica, the worker writes again as soon as it takes over.");
				if (stranger) return say(`To avoid it, connect ${the$1(node)} to ${the$1(stranger)} too: when the main database goes down, the replica takes over, and the worker starts writing to it.`);
				return say(`To avoid it, the database needs something to take over: a replica connected to it (to copy the data) and to ${the$1(node)} (so it has somewhere to write after the crash).`, ["replica"]);
			}
			if (!data.primary) return say(`To avoid it, connect ${the$1(node)} to the main database too: writes go in through it.`, ["db"]);
			if (data.heir) return say("It can't go to zero with these parts: the switch takes that long. The replica connected to the database and to the server is what keeps the loss this small.");
			if (stranger) return say(`To avoid it, connect ${the$1(node)} to ${the$1(stranger)} too: it is the one that takes over as the main database when it goes down.`);
			return say(`To avoid it, the database needs something to take over: a replica connected to it (to copy the data) and to ${the$1(node)} (so it has somewhere to turn). The replica answers reads and, ${secs$1(TIMING.failover)} after the crash, takes the writes too.`, ["replica"]);
		}
		case "lb-empty": return say("To avoid it, pull a wire from the load balancer to each server that will answer.");
		case "lb-no-healthy": return say("To avoid it, the load balancer needs more than one server: as long as one is up, requests keep being answered.");
		case "cdn-no-origin": return say("To avoid it, pull a wire from the CDN to a server or a load balancer.");
		case "replica-empty": return say("To avoid it, pull a wire from the main database to the replica: the copy arrives through it.", ["db"]);
		case "replica-readonly": return say("To avoid it, connect the server to the main database: writes go in through it.", ["db"]);
		case "queue-full": return say("To avoid it, the queue has to empty as fast as it fills: more workers pulling from it.", ["worker"]);
		case "worker-no-db": return say("To avoid it, pull a wire from the worker to the database.", ["db"]);
		case "job-stuck":
			if (node.kind === "server") return say("To avoid it, a queue with workers takes the heavy tasks out of the server: it writes the task down and frees the slot right away.", ["queue", "worker"]);
			if (node.kind === "queue" && !design.wires.some((w) => w.from === node.id)) return say("To avoid it, connect at least one worker to the queue.", ["worker"]);
			if (scope.machines) return say("To avoid it, put more workers on the same queue, or give them machines with more cores: each core processes one task at a time.", ["worker"]);
			return say(`To avoid it, put more workers on the same queue: each extra one processes ${worker$1.slots} tasks at a time.`, ["worker"]);
		case "no-handler": return say("");
	}
}
var levels$1 = {
	"no-ar": {
		title: "Going live",
		ask: "Put the BreadNow website online.",
		story: ["BreadNow delivers warm bread early in the morning. Until yesterday, orders came in by phone. Now the owner, Marta, wants a website.", "There aren't many visitors yet. Every visit looks up the menu, which is kept in the database."],
		scenario: "15 seconds of quiet traffic: 2 lookups per second.",
		phases: ["Quiet traffic"],
		hints: [
			"Drag a Server and a Database from the parts list onto the sheet.",
			"Tap the dot, then the other part, or drag a wire between them. Select a wire and use × to disconnect.",
			"Users talk to the server, and the server looks things up in the database."
		],
		lesson: {
			title: "Three tiers",
			body: "Almost every web system starts like this: someone asks, a server decides what to do, a database keeps the data. Notice that the server's slot stays busy while it waits for the database to answer. That will matter from here on."
		}
	},
	"maquina-maior": {
		title: "A bigger machine",
		ask: "Handle three times the people.",
		story: [
			"It worked: in its first week, the BreadNow website filled up with orders. Now, at bread time, three times as many people show up.",
			`A server handles ${server$1.slots} requests at a time. With all ${server$1.slots} slots busy, the next ones wait in a short line. When the line fills up, the server refuses them.`,
			"There are two ways to grow: swap the server for a bigger machine, or add more servers with a load balancer in front. Both work; what changes is the price. Every part has a monthly cost, written on it, and everything on the sheet added together has to fit the budget."
		],
		scenario: "Traffic climbs from 2 to 6 lookups per second.",
		phases: ["Early morning", "Bread time"],
		hints: [
			`Watch Server A at the peak: all ${server$1.slots} slots fill up and it starts refusing requests.`,
			"Select the server on the sheet and look for “Machine size” in its details. Size L would handle it, but it doesn't fit the budget.",
			"More machines: users only know one address, so put a Load balancer in front, connect the servers to it, and each server to the database. Then compare the cost of the two options."
		],
		lesson: {
			title: "Vertical or horizontal",
			body: `Both ways pass. Swapping for a bigger machine is vertical scaling: nothing changes in the drawing, and here the design costs ${money$1(costAt("server", 2) + db$1.cost)}. Adding servers behind a load balancer is horizontal scaling: ${money$1(lb$1.cost + 2 * server$1.cost + db$1.cost)}. At this size, vertical is cheaper because it skips the load balancer. But it has a ceiling: the L is the largest machine there is, and it costs more than four small ones. Horizontal has no ceiling, and if one server goes down the others keep going. The next sheet shows when each one pays off.`
		}
	},
	"saiu-no-jornal": {
		title: "Front-page news",
		ask: "Handle the traffic after the newspaper story.",
		story: ["The local paper ran a story about BreadNow. Tomorrow morning there will be a lot more people on the site at the same time: twice last week's peak.", "Last time, you could choose between a bigger machine and more servers. This time, do the math first: the budget is still tight."],
		scenario: "Traffic climbs from 3 to 12 lookups per second and stays there.",
		phases: ["Before the story", "Everyone read the paper"],
		hints: [
			"Try Server A at size L and run it: notice what fills up first, and the cost.",
			"Users only know one address. A Load balancer takes the requests and rotates them among the servers connected to it, and every new server needs the database too.",
			"With the servers split up, the bottleneck moves to the database. It keeps the data, so you can't just have several identical ones: the way out is a bigger machine."
		],
		lesson: {
			title: "Horizontal scaling",
			body: `Instead of one bigger machine, several identical ones behind a load balancer. Four S servers and a load balancer cost ${money$1(4 * server$1.cost + lb$1.cost)} and have the same ${4 * server$1.slots} slots as an L server, which costs ${money$1(costAt("server", 4))}. And there is no ceiling: if you need more, add one more. This works because servers don't keep anything. The database does, and that's why it grew the other way: vertically.`
		}
	},
	"pane-as-seis": {
		title: "Six a.m. outage",
		ask: "Keep serving when a server goes down.",
		story: [
			"Last week a server froze at 6 a.m., right at bread time. Marta wants a guarantee that this won't take the site down again.",
			"Today the site runs on two servers: an M, which does most of the work, and an S. And the monthly bill is already at the budget limit.",
			`In the test, a server goes down in the middle of the traffic and doesn't come back. The load balancer checks the health of its servers, but takes ${secs$1(TIMING.detect)} to notice the failure.`
		],
		scenario: "6 lookups per second. At 10 s, the busiest server goes down.",
		phases: ["A normal morning", "One server short"],
		hints: [
			"Which server is the busiest? That is the one that goes down. Can what is left handle 6 lookups per second?",
			"An S server handles about 3 lookups per second, and the M twice that. Adding one more S survives the crash, but it doesn't fit the budget.",
			"Swap the M server for an S and add one more S. Three equal ones cost less, and losing any of them leaves two standing."
		],
		lesson: {
			title: "Room to fail",
			body: "Redundancy isn't having two of everything: it's having capacity left over after a part goes down. If you need N servers to keep up, run N+1. A bigger machine instead of an extra one doesn't work: the big one does most of the work, and when it goes down it takes most of the capacity with it. And notice the second when the load balancer didn't know about the failure yet: the requests sent to the dead server were lost."
		}
	},
	cardapio: {
		title: "The menu by heart",
		ask: "Handle the line out the door without blowing the bill.",
		story: ["BreadNow grew, and almost everyone looks at the same items: French rolls, cheese bread, custard doughnuts.", "The system is being built again, from scratch, and this time you decide everything: the sheet starts with only the users, and the list has every part you already know plus a new one."],
		scenario: "Traffic climbs to 14 lookups per second, almost all for the same items.",
		phases: ["Bakery opening", "A line out the door"],
		hints: [
			"Start with what you already know how to build: load balancer, servers and database. Run the test and see where it gets tight.",
			`The S database handles ${db$1.slots} lookups at a time, and every request goes through it. More servers only send more lookups to the same database. And a bigger database would only cope with more servers, which doesn't fit the budget.`,
			"Almost everyone asks for the same items. Connect every server to a Cache: it answers what repeats, and then the S database can handle the rest."
		],
		lesson: {
			title: "Cache",
			body: `Keep the answer to what gets asked the most in memory. It works because access is uneven: a few items get most of the lookups. At first the cache is empty and everything goes straight to the database, and it warms up as the requests repeat. Swapping in an M database would not be enough: without the cache, each lookup holds a server slot until the database answers, and you would still be one server short. The two together add ${money$1(costAt("db", 2) - db$1.cost + server$1.cost)} a month, against ${money$1(cache$1.cost)} for the cache, which takes load off the database and the servers at once.`
		}
	},
	"nota-fiscal": {
		title: "Invoices",
		ask: "Issue invoices without freezing the site.",
		story: [
			`Every order now issues an invoice, and that is slow: ${secs$1(worker$1.jobMs)} of processing per invoice. At 7 a.m. the invoices arrive in a burst.`,
			"During the burst, the menu can't get slow for people who just want to look. And the customer doesn't need to wait for the invoice to be ready, only to know the order was received. But every invoice has to be issued.",
			"The sheet starts with only the users: build the whole system with the parts in the list."
		],
		scenario: "4 lookups per second the whole time. From 6 to 14 s, 2.5 invoices per second on top.",
		phases: [
			"Lookups only",
			"Invoice burst",
			"After the burst"
		],
		hints: [
			"Build what you already know and watch the servers during the burst: each invoice holds a slot for more than 3 seconds.",
			"More servers do serve everyone, but the menu gets slow. With a Queue connected, the server just writes the task down and lets the customer go right away.",
			"The queue needs Workers to pull the tasks, and each worker needs the database to save the result. One worker alone doesn't finish the invoices in time, and three don't fit the budget."
		],
		lesson: {
			title: "Queues and asynchronous work",
			body: "Slow work doesn't have to happen while the customer waits. The server leaves a note in the queue and answers right away. The workers process at their own pace. The queue absorbs the burst: it fills up fast, drains slowly, and nobody gets refused. More servers would serve everyone too, but the menu would get slow during the burst and they would sit idle the rest of the day."
		}
	},
	"foto-de-pao": {
		title: "Bread photos in 4K",
		ask: "Launch the menu with photos without blowing the bill.",
		story: ["The new menu has a big photo of every bread. Each visit loads several images, and they are always the same ten photos.", "The sheet starts with only the users, and the budget is tight: build the whole system with the parts in the list."],
		scenario: "4 lookups per second, and photos climb from 4 to 12 per second.",
		phases: ["New menu goes live", "Everyone looking at photos"],
		hints: [
			"Build what you already know and see what keeps the servers busy: most of it is photo requests, which don't even go through the database.",
			"The Cache keeps answers from the database. A photo is a file: what keeps copies of files is the CDN, and it answers without bothering the servers.",
			"Users only know one address: connect them to the CDN, and the CDN to the load balancer (or straight to a server)."
		],
		lesson: {
			title: "CDN",
			body: "A file that doesn't change can be delivered by a network of copies close to the user. The first time someone asks for a photo, the CDN fetches it from the origin and keeps it. From the second time on, it answers by itself. Anything dynamic still passes through it to the servers. A cache and a CDN both keep copies, but of different things: the cache, of what the server asks the database; the CDN, of the whole file, before it ever reaches the server."
		}
	},
	"banco-tropecou": {
		title: "The database stumbled",
		ask: "Hold the morning peak even with the primary database going down in the middle of it.",
		story: [
			"Last week the database went down at the busiest hour, and the site stayed off the air until someone restarted the machine. Marta doesn't want to go through that again.",
			`A replica keeps a copy of the primary database's data. It serves reads from the start and, ${secs$1(TIMING.failover)} after the primary goes down, takes over the orders too. That is, when it is connected properly.`,
			"The sheet starts with just the users: build the whole system. It has to hold the peak and keep serving after the crash, within the budget."
		],
		scenario: "Lookups climb from 5 to 12 per second, and orders from 1.5 to 2.5. At 14 s, in the middle of the peak, the primary database goes down and doesn't come back.",
		phases: [
			"A normal morning",
			"Morning peak",
			"No primary database"
		],
		hints: [
			"Start with the peak: 12 lookups per second do not fit in a single server, nor in two small ones, and the large machine blows the budget. And without a cache every lookup goes all the way to the database.",
			"A Replica only has the data if the primary database is connected to it. Without that wire, it gets lookups and has nothing to answer with.",
			"After the crash, every server needs a path to the replica: connect all of them to both databases. One that only knows the primary is left with no database."
		],
		lesson: {
			title: "Replicas and failover",
			body: "A replica gets a copy of everything the primary writes. With both up, it shares the reads. When the primary goes down, it is promoted and starts accepting writes. That switch is called failover, and it isn't instant: for a few seconds, orders fail. Designing for failure means choosing how much of that window you can accept. And a replica that gets no copy from the primary is worse than none: it gives a false sense of safety and still answers the reads it gets with an error."
		}
	},
	"dia-das-maes": {
		title: "Mother's Day",
		ask: "The busiest day of the year, with everything at once.",
		story: ["Mother's Day Sunday: menu, photos, orders and invoices, all at the same time. And something always breaks at the worst moment.", "You start with just the basics and the budget is tight. Use what you learned on the other sheets."],
		scenario: "Traffic grows to 12 lookups, 10 photos and 1.5 orders per second. From 8 to 18 s, 2 invoices per second on top. At 18 s, a server goes down.",
		phases: [
			"Early Sunday",
			"Mother's Day breakfast",
			"One server short"
		],
		hints: [
			"Run it once and see what breaks first. Fix one bottleneck at a time.",
			"Photos call for a CDN, repeated lookups call for a cache, invoices call for a queue and workers.",
			"A server will go down: keep capacity to spare after the crash, and let the load balancer route around it."
		],
		lesson: {
			title: "The full design",
			body: "No single part solves everything. Each one takes a kind of load off another: the CDN spares the servers, the cache spares the database, the queue spares whoever is waiting. Designing is finding the current bottleneck and knowing which part relieves it."
		}
	},
	"robo-na-porta": {
		title: "Bot at the door",
		ask: "Keep serving customers while a bot scrapes the menu.",
		story: [
			"A competitor set up a bot to copy BreadNow's prices. It asks for the whole menu, item by item, without stopping, all from the same address. And it is going to start right at lunchtime.",
			"The cache does not help against it: the bot asks for exactly what nobody asks for. Each of its requests takes up a server and goes all the way to the database, and real customers are left without a slot.",
			"The sheet starts with just the users: build the system for the lunch rush. Growing to take the bot as well does not fit the budget. And it is not even a customer: its requests do not count toward what the design has to serve."
		],
		scenario: `Customer lookups climb from 5 to 10 per second, with 1 order per second. At 8 s the bot arrives: another 14 requests per second, from a single address.`,
		phases: [
			"A normal morning",
			"Lunchtime",
			"The bot arrived"
		],
		hints: [
			"First build what serves the customers at the peak: load balancer, servers, cache and database. Run it and watch the servers when the bot arrives: its requests are the ones with a little antenna.",
			`A Rate limiter counts the requests from each address and lets only ${limiter$1.cap} per second through. A real customer never gets there; the bot goes way over.`,
			"It has to sit at the entrance, before the load balancer: connect the users to it, and it to the load balancer. What is cut there never reaches the servers."
		],
		lesson: {
			title: "Not every request deserves an answer",
			body: "Capacity is for customers. When one address alone sends more than everyone else put together, the cheap answer is not to grow: it is to refuse at the door. The rate limiter counts by origin, which is why it does not get in the way of people really using the site. It also protects you from your own mistakes: a broken app that keeps asking without stopping looks like a bot, and gets the same treatment."
		}
	},
	"parceiro-travou": {
		title: "The partner stalled",
		ask: "Keep the menu up when payments stop answering.",
		story: [
			"BreadNow now charges cards inside the site. A payment partner does the charging: the server calls the partner and, once it confirms, saves the order.",
			`Today, in the middle of the rush, the partner will be slow for a few seconds: instead of answering right away, it takes ${secs$1(RESILIENCE.stall)}. The server holds its slot while it waits, and the slots run out.`,
			"The sheet starts with the users and the partner, which belongs to someone else: build the rest. While the partner is slow, orders will fail, and there is no way around that. What must not happen is the menu going down with them."
		],
		scenario: "Lookups climb from 4 to 9 per second, with 2 orders per second. From 10 to 16 s, the payment partner is slow.",
		phases: [
			"All normal",
			"Traffic climbing",
			"Partner slow",
			"Partner back"
		],
		hints: [
			"Build the system for the peak and connect the servers to the partner. Run it and watch the slots when it gets slow: they fill up with orders waiting, and the lookups are left out.",
			`A Circuit breaker goes between the server and the partner. It waits only ${seconds$1(RESILIENCE.wait)} and, after ${breaker$1.cap} failures in a row, it opens: it starts refusing right away, without even calling.`,
			"Connect each server to the breaker, and the breaker to the partner, instead of connecting the servers straight to it. The order fails fast and the slot goes back to whoever wants to see the menu."
		],
		lesson: {
			title: "Fail fast",
			body: "A slow part takes down more than a dead one: something that is down answers with an error right away, something that stalls keeps everyone waiting. That is how the failure of an outside service becomes the whole site going down. The circuit breaker trades waiting for an error: it gives up early, opens (stops calling for a while) and, half-open, lets one request through to see if the service is back. You lose the orders of those seconds, most of them lost anyway, and save everything else."
		}
	},
	"encurtador-1": {
		title: "The basics",
		ask: "Design a URL shortener.",
		story: ["The question: design a service that turns a long address into a short one. Whoever opens the short one is sent to the original address.", "There are about 80 million new links a month, and each link is opened 10 times on average. Responses have to be fast and the service can't turn redirects away."],
		scenario: `Traffic climbs to 300 redirects and 30 new links per second. In the test, each request stands for 50 real ones: 300 redirects become 6.`,
		phases: ["Overnight", "Business hours"],
		hints: [
			"Start with the path of a redirect: user, server, database.",
			"One S server isn't enough, and users only know one address: a load balancer in front of several servers.",
			"Servers don't keep anything, so it doesn't matter which one answers. The link lives in the database."
		],
		lesson: {
			title: "Stateless servers",
			body: "The classic answer starts like this: a load balancer, a few identical servers and a database. Since servers don't keep anything, any of them can handle any redirect, and growing is just adding one more. Notice the ratio from the math: 10 reads for every write. The next questions dig into that.",
			vertical: "You passed with a single, bigger server. It holds here, but it has a ceiling: with twice the traffic only the L copes, and with three times not even that one does. And if the server goes down, the whole service goes down. In the interview, say so before they ask."
		}
	},
	"encurtador-2": {
		title: "A link went viral",
		ask: "What if a link goes viral?",
		story: ["Follow-up: someone famous posted one of the links, and within seconds everyone is opening the same address.", "The drawing is the same as in the previous step. Does it hold up?"],
		scenario: `Normal traffic continues, and a single link gets 350 more redirects per second (7 in the test).`,
		phases: ["A normal day", "The link went viral"],
		hints: [
			"Notice what fills up first: the servers or the database?",
			"Everyone is asking for the same link. Does it make sense to ask the database every time?",
			"A Cache connected to the servers keeps the most-opened links. A bigger database would not fix it alone: without the cache, the servers would be the ones filling up."
		],
		lesson: {
			title: "Cache and hot keys",
			body: "When everyone asks for the same thing, keeping the answer in memory takes most of the load off the database. It works especially well for a URL shortener, because a link's address almost never changes: the cache doesn't go stale. In the interview, this is the hot key problem, and the cache is the expected answer."
		}
	},
	"encurtador-3": {
		title: "The database went down",
		ask: "What if the database goes down?",
		story: ["Last question: the database goes down in the middle of the day and won't be back soon.", "People opening a link can't be left without an answer. People creating a new link can wait a few seconds, but not many."],
		scenario: "300 redirects and 30 new links per second. At 10 s, the database goes down and doesn't come back.",
		phases: ["Everything up", "No primary database"],
		hints: [
			"Without a database, only what is in the cache keeps answering.",
			"A Replica keeps a copy of the data. It needs to be connected to the database and to every server.",
			"For a few seconds, until the replica takes over, new links fail. Redirects keep going, through the replica and the cache."
		],
		lesson: {
			title: "Replicas and failover",
			body: "With a replica, redirects don't even notice the failure: it already had the data and starts answering on its own. Only new links fail for a few seconds, until it is promoted. For a read-heavy system that's a good trade: reads always up, writes with a short window of failure. In the interview, say out loud which side you protected and why."
		}
	},
	"notificacoes-1": {
		title: "The basics",
		ask: "Design a notification system.",
		story: ["The question: design the system that sends alerts to people's phones (your order is out for delivery, someone commented on your photo). Other systems ask for the send, and the app looks up each person's alert inbox.", "There are about 5 million alerts a day. Sending one is slow: talking to the phone alert service takes a few seconds. Whoever asked for the send can not be left waiting, and opening the alert inbox has to be fast."],
		scenario: `Traffic climbs to 200 lookups and 60 alerts per second. In the test, each request stands for 50 real ones: 200 lookups become 4.`,
		phases: ["Small hours", "Busy day"],
		hints: [
			"Start with the path of a lookup: user, server, database. Then watch what happens to the server when an alert comes in to be sent.",
			`Sending an alert holds a server slot for ${secs$1(worker$1.jobMs)}. Meanwhile, people who only want to look something up wait.`,
			"With a Queue, the server only writes the alert down and answers right away. The Workers send at their own pace: two keep up with normal traffic."
		],
		lesson: {
			title: "Slow work goes to the queue",
			body: "The classic answer for notifications is asynchronous: the server accepts the request, leaves a note in the queue and answers right away, and the workers do the sending at their own pace. That way slow work does not take up the slots of whoever is serving, and opening the alert inbox stays fast. In the interview, say what it costs: the alert goes out a few seconds later, and whoever asked for the send only knows it was accepted, not that it arrived."
		}
	},
	"notificacoes-2": {
		title: "The campaign",
		ask: "What if marketing sends an alert to everyone?",
		story: ["Follow-up question: marketing fires off a campaign, and in a few seconds more alerts come in than in the whole minute.", "The campaign alerts do not have to go out right away, but almost all of them have to go out before the test ends. And opening the alert inbox can not get slow in the meantime."],
		scenario: `At 6 s the campaign comes in: 250 alerts per second for 5 seconds (5 per second in the test), on top of normal traffic.`,
		phases: [
			"Normal day",
			"The campaign",
			"Draining the queue"
		],
		hints: [
			"Watch the queue during the campaign: it fills fast and drains slowly. That is the queue doing its job.",
			"What decides it is whether the queue drains in time. The campaign is about 20 alerts more than usual, and what drains them is the worker capacity left over afterwards.",
			"With two workers almost nothing is left over after the campaign; with three, there is enough. And the servers take the peak too: writing to the queue is quick, but that is a lot of requests at once."
		],
		lesson: {
			title: "The queue absorbs the peak",
			body: "Without a queue, the system would have to be the size of the peak all day long. With one, the peak becomes waiting: the queue fills in seconds and the workers drain it at their own pace. What you size stops being \"how many alerts per second at the worst moment\" and becomes \"how long the queue may take to drain\". In the interview, this is the moment to talk about deadlines: a campaign alert can be a minute late, a sign-in code can not."
		}
	},
	"notificacoes-3": {
		title: "A worker went down",
		ask: "What if a worker goes down in the middle of the campaign?",
		story: ["Last question: in the middle of the campaign, one of the workers goes down and does not come back.", "No alert may be lost because of that, and the campaign still has to finish going out."],
		scenario: "The same campaign as the previous step. At 9 s, the busiest worker goes down and does not come back.",
		phases: [
			"Normal day",
			"The campaign",
			"One worker down"
		],
		hints: [
			"Watch what happens to the alerts that were in the worker that went down: they go back to the queue.",
			"Nothing is lost, but now there is one worker fewer to drain the queue in time.",
			"Headroom is having a worker to spare after the crash: if three could handle the campaign, that makes four."
		],
		lesson: {
			title: "The queue does not forget",
			body: "An alert only leaves the queue when the worker is done. If the worker goes down halfway, the task goes back and another one picks it up: that is why losing a worker costs time, not alerts. What is left to solve is capacity, the usual math: the system has to keep up with one machine down. In the interview, mention the side effect: a task that goes back can be done twice, so sending has to survive repetition without delivering the same alert two times."
		}
	},
	"video-1": {
		title: "The basics",
		ask: "Design a video site.",
		story: ["The question: design a site where people upload videos and watch other people's.", "There are about 40 million views and 1.3 million uploads a day. Every uploaded video has to be converted before it goes live, and that takes a while. Uploads come in waves: when a match ends, everyone sends theirs at the same time."],
		scenario: `Traffic climbs to 450 videos watched and 150 pages per second. At 12 s a wave of uploads comes in: 200 per second for 4 seconds. In the test, each request stands for 50 real ones: 450 videos become 9.`,
		phases: [
			"Small hours",
			"Busy day",
			"Wave of uploads",
			"After the wave"
		],
		hints: [
			"These are two very different paths. Watching is delivering a file that does not change. Uploading is heavy work that nobody needs to wait for.",
			"The video is a static file: the CDN delivers it without taking up a server. Connect the users to it, and it to the load balancer.",
			"The conversion goes to a Queue, and the Workers pull from it. The wave is about 15 extra uploads: the queue holds them, and two workers drain it in time."
		],
		lesson: {
			title: "Two paths",
			body: "A video site is two systems in one. Watching is reading a file that does not change: it goes to the CDN, which delivers from close to the user and takes most of the views off the servers. Uploading is heavy work that comes in waves: it goes to the queue, and the workers convert at their own pace. In the interview, splitting the two right at the start shows you read the numbers: 30 views for every upload, and each upload is far more work."
		}
	},
	"video-2": {
		title: "A video went viral",
		ask: "What if a video goes viral?",
		story: ["Follow-up question: a video takes off, and in a few seconds everyone is watching the same video and opening the same page.", "The drawing is the same as the previous step. Does it hold?"],
		scenario: `Normal traffic continues, and one video alone reaches another 400 views and 250 pages per second (8 and 5 in the test).`,
		phases: ["Normal day", "The video went viral"],
		hints: [
			"The video file is already handled by the CDN: after the first time, it does not even ask the servers.",
			"The video page is another story: title, author and view count come from the database, and everyone asks for the same one.",
			"A Cache connected to the servers keeps the most requested page. One more server would hold too, but it does not fit the budget."
		],
		lesson: {
			title: "Each layer with its own memory",
			body: "A viral video is two peaks. The file one, the CDN absorbs on its own: it is the same file for everyone. The page one lands on the servers and the database, and there the cache is what solves it, by keeping the answer ready. It is the same idea in two places: keep close to whoever asks the things many people ask for alike. In the interview, say what each one keeps and for how long: the file never changes, the view count changes all the time."
		}
	},
	"video-3": {
		title: "A server went down",
		ask: "What if a server goes down while the video is hot?",
		story: ["Last question: with the viral video still going, the busiest server goes down and does not come back.", "The site may lose the requests that were on that server, but it has to keep serving."],
		scenario: "The viral video is still going. At 10 s, the busiest server goes down and does not come back.",
		phases: ["Viral video going", "One server down"],
		hints: [
			"The CDN and the cache stay up, but whatever they do not have stored still goes through the servers.",
			"With two servers, losing one is losing half. What is left has to keep up on its own.",
			"Headroom is having a server to spare after the crash: one or two more, behind the same load balancer."
		],
		lesson: {
			title: "Room to lose one",
			body: "The CDN and the cache reduce the load, but they do not replace the servers: whatever is not stored still needs someone to serve it. Redundancy is the usual math, done with one machine down. With two servers, a crash takes half the capacity; with four, a quarter. In the interview, this is the natural close: after showing the system is fast, show it stays up when a part fails."
		}
	},
	"loja-1": {
		title: "The basics",
		ask: "Design an online store.",
		story: ["The question: design an online store. People open a product page, run searches, look at the photos and buy.", "There are about 20 million lookups a day. A payment partner, run by another company, charges the card: the server calls the partner and, once it confirms, saves the order. It is already on the sheet."],
		scenario: `Traffic climbs to 300 lookups, 300 photos and 40 orders per second. In the test, each request stands for 50 real ones: 300 photos become 6.`,
		phases: ["Morning", "Busy store"],
		hints: [
			"There are three paths. A lookup reads from the database. A photo is a file that does not change. An order only closes after the payment partner confirms.",
			"A photo is a static file: the CDN delivers it without taking up a server. Connect the users to it, and it to the load balancer.",
			"To sell, every server needs two wires: one to the database and one to the partner. Without the second, no order goes through."
		],
		lesson: {
			title: "Three requests, three paths",
			body: "A store looks like one system, but each kind of request weighs on a different place. A photo is a file that does not change: the CDN keeps it and, from the second time on, delivers it without taking up a server. A lookup reads from the database. An order is the only one that depends on someone outside: the payment partner, which you do not control. In an interview, separating the paths right at the start already shows where each problem will appear when traffic climbs."
		}
	},
	"loja-2": {
		title: "The sale",
		ask: "What about the day of the sale?",
		story: ["Follow-up question: the store announces a sale, and traffic doubles in a few seconds. Nearly everyone opens the pages of the same products.", "The same system issues the invoice for every sale, from the site and from the shops, and issuing an invoice takes a while. In the middle of the sale, a batch of invoices that was on hold comes in all at once. The design is the one from the previous stage. Does it hold?"],
		scenario: `Traffic climbs to 575 lookups, 500 photos, 50 orders and 40 invoices per second. At 11 s the batch comes in: 175 invoices per second for 4 seconds (3.5 in the test).`,
		phases: [
			"Before the sale",
			"The sale opened",
			"Batch of invoices",
			"Sale under way"
		],
		hints: [
			"With twice the traffic, three servers are not enough: the sale needs five. And a product page repeats: a Cache keeps the ready answer and takes that weight off the servers and the database.",
			"An invoice is slow work, and the batch arrives all together. A Queue holds the invoices and the Workers issue them at their own pace, without holding a server slot.",
			"Connect every server to the cache and to the queue. A server left out of the queue keeps issuing the invoice itself, and its user waits for the invoice to be ready."
		],
		lesson: {
			title: "What repeats and what takes long",
			body: "Growing is not just adding servers. What repeats goes to the cache: the answer is ready and never reaches the database. What is slow and nobody needs to wait for goes to the queue: the server writes it down, answers, and the workers do it at their own pace. These are two different problems, and the part for one does not solve the other: a cache does not issue an invoice, a queue does not speed up a lookup. In an interview, show which request squeezes which part: that is what justifies every box in the design."
		}
	},
	"loja-3": {
		title: "All at once",
		ask: "What if everything goes wrong on the same day?",
		story: ["Last question: it is the biggest day of the year. Traffic goes past the sale, and everyone is hunting for deals: searches grow, and each one is different from the next. On the same day, two things go wrong. A competitor sets up a bot to copy the prices: it runs searches without stopping, all from the same address. And the payment partner gets slow for a few seconds.", "The bot is not a customer: its requests do not count. While the partner is slow, orders will fail, and there is no way around that. What must not happen is the whole store going down with them."],
		scenario: `Traffic climbs to 750 lookups (250 of them searches), 500 photos, 60 orders and 60 invoices per second, with a batch of 200 invoices per second at 11 s. At 8 s the bot arrives: another 600 searches per second, from a single address (12 in the test). From 13 to 18 s, the payment partner is slow.`,
		phases: [
			"The sale opens",
			"The bot arrived",
			"Partner slow",
			"Partner back"
		],
		hints: [
			"Run the design from the previous stage and read the report: there are three problems at once. Start with the bigger traffic: it needs one more server and one more worker. And a search does not repeat, so the cache does not help: a Replica shares the reads with the database. Connect the database to it, and each server to both.",
			`The bot's requests are the ones with a little antenna. A Rate limiter lets only ${limiter$1.cap} per second through from each address. It sits between the CDN and the load balancer: connect the CDN to it, and it to the load balancer.`,
			`With the partner slow, every order holds a slot while it waits. A Circuit breaker waits only ${seconds$1(RESILIENCE.wait)} and gives up: connect each server to it, and it to the partner, in place of the direct wires.`
		],
		lesson: {
			title: "Each defense answers one failure",
			body: "A big system is not one idea: it is a stack of answers, each for one problem. The CDN and the cache keep what repeats. The replica shares the reads. The queue absorbs the burst. The limiter refuses whoever abuses. The breaker keeps slowness outside from becoming yours. Take any one away and the others do not cover the gap. In an interview, this is the close: say what each part of the design is for and what would happen without it."
		}
	},
	"feed-1": {
		title: "The basics",
		ask: "Design the feed of a social network.",
		story: ["The question: design the feed of a social network. Each person opens their own timeline, with the posts of the people they follow, and now and then posts something.", "There are about 35 million reads a day. And each person's timeline is different from everyone else's: almost no request repeats."],
		scenario: `Traffic climbs to 400 reads and 100 posts per second. In the test, each request stands for 50 real ones: 400 reads become 8.`,
		phases: ["Quiet time", "Rush hour"],
		hints: [
			"Nearly everything here is a read, and one server cannot keep up. Start with the usual: a Load Balancer and four servers, all connected to the database.",
			"With four servers, the database is the one refusing: every read ends up there. The Cache does not fix it, because it only keeps what repeats, and here each person reads a different timeline.",
			"What splits reads that do not repeat is the Replica, a copy of the database. Connect the database to it, and each server to both. With it, three servers are enough: the fourth can go."
		],
		lesson: {
			title: "Reads that do not repeat",
			body: "On a social network nearly every request is a read, and each person reads their own timeline. The cache only helps when many people ask for the same thing: here it almost never hits. What works is having more than one database answering: the replica is a copy that shares the reads with the primary, and posts still go in through the primary only. In an interview, it is worth asking early whether what people read is the same for everyone or belongs to each person. The answer decides between cache and replica."
		}
	},
	"feed-2": {
		title: "Someone famous posts",
		ask: "What if someone famous posts?",
		story: ["Follow-up question: every post has to be delivered, that is, copied into the timeline of everyone who follows the author. It is slow work, and nobody waits for it. On a normal day there are few deliveries.", "Then an account with 800 thousand followers posts. Its delivery comes all at once, and within seconds everyone is opening the same post. The design is the one from the previous stage. Does it hold?"],
		scenario: `The traffic from before goes on (400 reads and 100 posts per second), plus 25 deliveries per second. At 8 s the famous post goes out, and its reads climb to 250 per second (5 in the test). At 10 s its delivery arrives: 200 per second for 4 seconds (4 in the test).`,
		phases: [
			"Filling up",
			"Famous post",
			"After the delivery"
		],
		hints: [
			"There are two new problems. Delivery is slow work that arrives all at once. And the famous post is a single read, asked for by many people.",
			"Delivery is work for a Queue and Workers: the server writes the delivery down and answers right away, and the workers do it at their own pace. Connect every server to the queue, the queue to two workers, and each worker to the database.",
			"The famous post repeats, and now the Cache helps: connect every server to it. And, with more people reading, the servers go from three to five."
		],
		lesson: {
			title: "Write once, deliver to many",
			body: "On a social network, posting is not a single write: the post has to show up in the timeline of every follower. For someone with a hundred followers, that is little. For someone with a million, it is an avalanche. That is why delivery leaves the path of the request: the server saves the post, puts the delivery on the queue and answers. And the post everyone opens is a case for the cache: one answer, the same for many people. In an interview, this is the question that tells who knows the problem: what happens when the most followed account posts?"
		}
	},
	"feed-3": {
		title: "The database goes down mid-delivery",
		ask: "What if the database goes down mid-delivery?",
		story: ["Last question: the network has grown, and the famous account posts again. In the middle of the delivery, the primary database goes down and does not come back.", "A replica takes its place within seconds. In that gap some posts are lost, and nothing can be done about that. What cannot happen is the network no longer showing timelines, or the delivery being left half done."],
		scenario: "Traffic climbs to 550 reads, 100 posts and 50 deliveries per second. The famous post goes out at 8 s and its delivery arrives at 10 s, as before. At 12 s, the primary database goes down and does not come back.",
		phases: [
			"Filling up",
			"Famous post",
			"Without the primary"
		],
		hints: [
			"Run the design from the previous stage and read the report. When the database goes down, the replica takes over the writes, but is left alone with every read. A second Replica shares that load: connect the database to it, and each server to it as well.",
			"Whoever writes needs to know where to go when the primary goes down. The servers already know the replicas. The workers write too: connect each worker to both replicas, or the delivery stops halfway.",
			"The network has grown: the traffic now asks for six servers, and the deliveries for three workers."
		],
		lesson: {
			title: "Whoever writes must know the stand-in",
			body: "The replica is not only there to share reads: it is what takes over when the primary goes down. But the switch only works for those who know the replica. A server connected to both databases keeps writing. A worker that only knows the primary has nowhere to write, and the delivery stops halfway. And after the switch there is one database fewer: if the numbers were already tight, the reads no longer fit. In an interview, this is the closing: for each part that can go down, say who takes over, who needs to know about it and how much slack is left afterwards."
		}
	},
	"api-1": {
		title: "The basics",
		ask: "Design a public payments API.",
		story: [
			"The question: design a payments API. Stores run by other companies call your API to charge a card and, later, to look up whether the charge was approved. A person taps pay at the store, and the one that talks to you is the store's app.",
			"There are about 9 million charges a day. Each one is approved by the card network, which belongs to another company: the server calls the network and, once it answers, saves the charge. It is already on the sheet, under the name Partner.",
			"The API's contract promises a fast answer. And the app insists: when it gets no answer, it sends the request again. Click the users to see how it does that."
		],
		scenario: `Traffic climbs to 125 lookups and 100 charges per second. In the test, each request stands for 50 real ones: 100 charges become 2.`,
		phases: ["Small hours", "Business hours"],
		hints: [
			"Start with the path of the two requests. A lookup: users, server, database. A charge goes through the card network first: connect the server to the Partner as well.",
			`A charge is the request that holds a server the longest: it waits for the network and then for the database, and the slot stays taken for ${seconds$1(SLOT_MS.charge)}, counting the trip there and back of each call. A lookup takes ${seconds$1(SLOT_MS.read)}. One server cannot keep up, and the users only know one address: a load balancer in front of several.`,
			"With two servers nothing is lost, because the app insists, but lookups go past 3 s. It takes three servers. And the Cache does not help here: nearly every lookup is for a different charge."
		],
		lesson: {
			title: "Other people's time is yours",
			body: "In an API that depends on someone outside, that someone's time goes on your bill: while the network has not answered, the server's slot stays taken. That is why a charge weighs more than twice a lookup, and it is what takes up the servers the most. And notice what happens when you are one server short: since the caller is a program that tries again, no request is lost. What shows up is delay. In an API, watch the response time, and not just the error rate."
		}
	},
	"api-2": {
		title: "A customer stuck in a loop",
		ask: "What if one store's system sends charges without stopping?",
		story: [
			"Follow-up question: the API has grown. Now the stores' app checks the same charge several times, until it is approved: lookups have started to repeat.",
			"And one of the stores has a bug in its system: it got stuck in a loop and sends the same charge without stopping, all from the same address. It is not an attack: it is a paying customer with a mistake in its program. But it turns into a bot. On its own, it sends five times the charges of all the other stores together.",
			`Each store's plan allows ${limiter$1.cap * 50} charges per second. Whatever the looping store sends beyond that may come back with an error, and its requests do not count. What must not happen is one customer's bug taking the others down. The design is the one from the previous stage. Does it hold?`
		],
		scenario: `Lookups climb to 175 per second, with the same 100 charges. At 9 s the looping store starts: another 500 charges per second, from a single address (10 in the test).`,
		phases: ["API up", "Store in a loop"],
		hints: [
			`The looping store's requests are the ones with a little antenna. A Rate limiter lets only ${limiter$1.cap} per second through from each address (${limiter$1.cap * 50} real ones): that is the plan's limit. It sits at the entrance: connect the users to it, and it to the load balancer.`,
			"What the limiter lets through is still a charge, and each one holds a slot while it waits for the network. With the limiter on the sheet, the three servers become four.",
			"Lookups repeat now: a Cache keeps the answer and takes that weight off the servers and the database. Connect every server to it. A cache does not keep a charge: each one has to go all the way to the network."
		],
		lesson: {
			title: "A limit per customer",
			body: "In a public API, the limiter is not only a defense against an enemy: it is the rule of the contract. Each customer has its quota, and whatever goes past it comes back with an error at the door, without reaching the servers. That is what keeps one customer's bug from becoming everyone's outage. Growing to absorb the loop does not work: without the limiter, not even the six servers on this sheet hold. Notice two things. The cache and the limiter solve different problems: many people asking for the same thing is a case for the cache, and one caller asking too much is a case for the limiter. And the quota is not free: what the limiter lets through takes up a slot like any other request. The system is sized for each customer's quota, and not for the abuse."
		}
	},
	"api-3": {
		title: "The card network stalls",
		ask: "What if the card network gets slow?",
		story: [
			`Last question: the looping store has not fixed its system yet, and traffic has grown a little more. In the middle of the test the card network gets slow for a few seconds: instead of answering right away, it takes ${secs$1(RESILIENCE.stall)}.`,
			"In a store, an order placed at that moment is lost. Here the caller is a program, and it can try again: the contract asks for 95% of the charges to go through anyway, and for lookups to stay fast.",
			"Click the users to choose what the stores' app does when it gets no answer: you are the one who writes the library it uses to call the API."
		],
		scenario: "Charges climb to 115 per second, with the same 175 lookups and the looping store from 5 s on. From 12 to 16 s, the card network is slow.",
		phases: [
			"API up",
			"Stall",
			"Network back"
		],
		hints: [
			`Run the design from the previous stage and read the report. With the network slow, every charge holds a slot while it waits. A Circuit breaker waits only ${seconds$1(RESILIENCE.wait)} and gives up: connect each server to it, and it to the Partner, in place of the direct wires.`,
			`With the breaker, a charge fails fast. Now it still has to go through: click the users. Retrying right away, the ${API_RETRY.tries} attempts are spent in about 6 seconds, and the breaker has not closed again yet. Waiting longer each time (${seconds$1(API_RETRY.pause * 1e3)}, then ${seconds$1(API_RETRY.pause * 2e3)}), one of them arrives after it has.`,
			"The servers go from four to six, for two reasons. Traffic has grown, and with the breaker in the path every charge holds its slot a little longer: the fifth is already needed with the network running normally. The sixth is for the wave: when the breaker closes, the charges that were waiting come back together with the new ones."
		],
		lesson: {
			title: "Fail fast and try later",
			body: "The breaker trades a wait for an error: the charge fails fast and the slot goes back to the lookups. On its own, it only saves everything else. What saves the charge is the caller: if the app tries again after a pause, and each pause is twice the one before, one of the attempts arrives with the network back. Retrying right away recovers only part of them: the attempts run out with the breaker still open. And none of this is free: when the network comes back, the postponed charges arrive together with the new ones, and the system needs headroom for that wave. In a real API there is one more precaution: each charge carries its own number (the idempotency key), so that a second attempt does not charge twice."
		}
	},
	laboratorio: {
		title: "Photo lab",
		ask: "Develop everyone's photos for as little as possible.",
		story: [
			"Revela is an online photo lab. People send their photos, the system develops each one (fixes the color, crops, makes the sizes) and they show up in the gallery of whoever sent them.",
			"Photos arrive in albums, 4 at a time. Developing is heavy work, and nobody watches a photo being developed: it can take a while, as long as every one gets done. The gallery, though, has to open fast.",
			"Here the machines come from a catalogue, with cores and memory. The spec sheet says how much each one can handle: do the math before you choose."
		],
		scenario: "Traffic climbs to 6 gallery visits and 1.5 photos sent per second. The photos arrive in albums of 4, all at once.",
		phases: ["Weekday", "Weekend"],
		hints: [
			"Add up the MB per second of each kind of request and divide by the speed of each part: the result is how many cores it needs.",
			"Developing: 1.5 photos per second, 4 MB each, is 6 MB per second. A worker handles 1 MB per second per core, so that is 6 worker cores.",
			"Check the memory: each photo takes 600 MB while it is inside a machine, and an album is 4 at once. That is 2.4 GB in the server when the album arrives, and again in the database when the 4 are done together."
		],
		lesson: {
			title: "Sizing by the numbers",
			body: "Capacity is arithmetic: what arrives per second, divided by what one core can handle. Memory is the other half: what is inside at the same time, times what each request takes. The math gives the minimum, and the headroom is what holds the peak. And the machine family matters: work that only computes asks for cores, work that holds a lot at once asks for memory. And speed has a price: the gallery waits at the database, behind the photos being saved, and it is more cores there that open it faster. But here, where cost weighs more, they rarely pay for themselves."
		}
	},
	embarque: {
		title: "Boarding gate",
		ask: "Answer fast when everyone checks their flight at once.",
		story: [
			"Sabiá is an airline. In the app, passengers look up their flight (gate, time, seat) and check in.",
			"When a flight is rescheduled, the alert reaches everyone's phone at the same moment and everyone opens the app together: lookups arrive in bursts of 10. A passenger whose gate is closing won't wait.",
			"Here the score rewards fast answers: time weighs more than cost. And in the middle of the rush a server goes down, as servers do."
		],
		scenario: "There are 3 lookups per second throughout. At 8 s a flight is rescheduled and 12 more per second come in, in bursts of 10. Check-ins run at 1.5 per second. At 14 s, a server goes down. It can be any of them: the design has to survive losing each one.",
		phases: [
			"Normal boarding",
			"Flight rescheduled",
			"One server down"
		],
		hints: [
			"A burst is 10 lookups at once, and each one holds a server core for 0.2 s (2 MB, at 10 MB per second). With 10 cores they all go through together; with 5, half of them wait for the other half.",
			"Count the cores without your biggest server: that is how the system spends most of the peak. Several smaller machines lose less when one goes down.",
			"The lookups are always for the same few flights. With a cache, almost none of them reach the database, which is left with the check-ins: each one holds one of its cores for 0.5 s."
		],
		lesson: {
			title: "Headroom is response time",
			body: "When requests arrive together, the ones that don't find a free core wait, and that wait is the response time. Capacity on average isn't enough: what decides it is how many cores are free when the burst hits, counting one machine down. In a system where the fast answer is the product, headroom isn't waste. But there is a point where it stops paying off: once the whole burst fits at once, an extra core only costs."
		}
	},
	matricula: {
		title: "Enrollment day",
		ask: "Serve the enrollment rush even if the city's biggest machine goes down.",
		story: [
			"The city opens school enrollment today. Each family fills in its details on the portal, and the system builds the enrollment form as a PDF and saves the enrollment.",
			"The servers are the ones the city already bought, in different tenders: a big one and two small ones. None of them can be swapped. You can buy more, but it is public money.",
			"Last year the big server went down in the middle of the morning, and enrollment stopped until the next day. This year the city wants a system that stays up if that happens again."
		],
		scenario: "When enrollment opens, traffic climbs to 15 forms and 2 enrollments per second. At 15 s, a server goes down. It can be any of them: the design has to survive losing each one.",
		phases: [
			"Before opening",
			"Enrollment open",
			"One server down"
		],
		hints: [
			"Building a form holds a core for 0.6 s (6 MB, at 10 MB per second). At 15 per second, that is 9 cores busy. The three city servers have 12. Without the big one, 4 are left.",
			"The load balancer starts on plain round robin: one request to each server, whatever its size. With the three city servers, each one gets 5 forms per second, which need 3 cores. The small one only has 2: the wait grows until the memory runs out. Buying two more servers does not save the small one: when one goes down, each share still needs more than 2 cores. Click the load balancer to see the other ways to split.",
			"Weighted round robin splits by cores: a server with twice the cores gets twice the requests. With it you can mix sizes and buy only what is missing for the day without the big one."
		],
		lesson: {
			title: "Do the math without your biggest machine",
			body: "Plain round robin counts requests, not capacity: with machines of different sizes it drowns the small one while the big one sits idle. Weighted gives each machine the share it can take, and that is what lets you mix sizes. Least connections looks clever, but it does not know anyone's size either: it evens out how many requests are in progress, and a small machine with the same number is under more pressure. But splitting well is not enough when most of the capacity lives in a single machine: the day it goes down, the others come up short. What you buy is the headroom for that day."
		}
	},
	"ultimo-dia": {
		title: "Deadline day",
		ask: "Answer the estimates right away, in the middle of the last-minute returns.",
		story: [
			"It is the last day to file the income tax return, and the app is packed. Some people are estimating how much they will pay: a quick calculation. Others are filing their return: checking each one holds a server core for more than 2 seconds.",
			"People estimating want the answer right away, and that is the time the score measures. But the estimates arrive mixed in with the returns, and in the middle of the rush a server goes down.",
			"The load balancer starts on plain round robin. It splits the requests into equal shares, but one request is not the same as another."
		],
		scenario: "Traffic climbs to 8 estimates and 1.5 returns per second. At 12 s, a server goes down. It can be any of them: the design has to survive losing each one.",
		phases: [
			"Morning",
			"Last hour",
			"One server down"
		],
		hints: [
			"Each return holds a core for 2.2 s: 0.2 s to receive it and 2 s to check it (2 MB, at 1 MB per second). At 1.5 per second, that is about 3.3 cores busy all the time. Do the math without your biggest server.",
			"With round robin, one server can get two returns in a row while its neighbor only gets estimates. On a 2-core machine, an estimate that lands there waits for a return to finish.",
			"Least connections sends each request to the server with the fewest requests in progress: a server stuck on returns stops getting more. With it, several small machines work like one big one."
		],
		lesson: {
			title: "Requests are not all alike",
			body: "Round robin splits the requests into equal shares, and that is only fair when the requests are equal. With light and heavy ones mixed, one server gets stuck on the heavy ones and the light ones that land there wait, even with the neighbor free. Least connections looks at what each server is doing right now, and steers around it. Bigger machines fix it too, because they pool the cores in one place, but the headroom to survive a crash costs more: a big spare server costs more than a small one."
		}
	},
	deploy: {
		title: "Friday deploy",
		ask: "Keep selling when a server comes up broken.",
		story: [
			"Feirinha is an online market. Customers search for a product and check out, and checking out is heavy: it holds a server core for more than 2 seconds.",
			"Every Friday afternoon the team ships a new release, one server at a time. Today the release is broken: the server that gets it stays up but returns an error right away, until someone notices and rolls it back.",
			"The load balancer came set to least connections, which is what worked best with light and heavy requests. Run the test and watch what it does with the broken server."
		],
		scenario: "Traffic climbs to 3 searches and 3 checkouts per second. At 10 s, one server gets the broken release and spends 8 s answering with errors. It can be any of them: the design has to survive the fault in each one.",
		phases: [
			"Friday afternoon",
			"Traffic rising",
			"Broken release",
			"Release fixed"
		],
		hints: [
			"The broken server answers right away, so it almost never has a request in progress. To least connections, that is the freest server: it sends far more than its share there.",
			"With round robin, the broken server gets only its share. With 4 servers, a quarter of the requests in that stretch fail; with 6, a sixth.",
			"Without least connections, searches wait behind checkouts again. More servers fix both things: there are cores to spare, and the share of each one gets smaller."
		],
		lesson: {
			title: "Fast is not healthy",
			body: "Least connections measures how busy a server is, not how healthy. A server that returns errors right away never piles up requests, looks like the freest one and draws far more than its share: the load balancer becomes a funnel into the fault. Round robin looks at nothing, and here that protects you: it gives every server the same share, so the damage is the size of one server. The more servers, the smaller the share. In a real system, the lasting fix is for the load balancer to judge health by the answers, not just by the server being up."
		}
	},
	resultado: {
		title: "Results are out",
		ask: "Let everyone see their grade, even when the database slows down.",
		story: [
			"The exam results come out today. At the set time, everyone opens the app and looks up their grade.",
			"Last year the database slowed down for a few seconds. The app got no answer within 3 s, took it for a failure and tried again, up to 4 times. The database went back to normal, but the system did not.",
			"Click the users to choose what the app does when it gets no answer. It is public money: here cost weighs more than time."
		],
		scenario: "Traffic climbs to 10 pages and 5 lookups per second. The pages arrive in bursts of 5. At 8 s the database gets 10 times slower, for 6 s.",
		phases: [
			"Beforehand",
			"Results out",
			"Slow database",
			"Database recovered"
		],
		hints: [
			"Opening a page holds a server core for 0.3 s, and a lookup for 0.2 s. With 10 pages and 5 lookups per second, that is 4 cores for normal traffic alone. When the database recovers, the repeated lookups come on top of that.",
			"An abandoned attempt does not leave the line at the database, and the new one goes to the back of the same line. An app that retries right away keeps the line full of requests nobody is waiting for anymore.",
			"With pauses that double (3 s, then 6 s), one of the attempts arrives after the database has recovered. But it needs spare cores to clear what piled up: in normal traffic the lookups already take 1.25 of its cores, and with 2 there is little to spare."
		],
		lesson: {
			title: "Retrying is load too",
			body: "Every extra attempt is an extra request, and it arrives just when the system can take the least. The database gets better and finds a line of requests nobody is waiting for anymore: that is a retry storm. Not retrying avoids the storm, but it lets down whoever arrived at the bad moment. The middle ground is retrying with pauses that double (exponential backoff): the database gets time to clear the line, and one of the next attempts finds it recovered. In a real system each pause also gets a little randomness (jitter), so that not everyone comes back in the same second."
		}
	},
	placar: {
		title: "Final score",
		ask: "Show the score to everyone without taking the database down each time a copy expires.",
		story: [
			"A sports paper is covering the final live. The whole audience opens the same three screens (score, play by play and stats), and lots of people comment.",
			"Building a screen is hard work: the database reads 12 MB to deliver 1. With a cache you can build it once and serve it to everyone. But the match moves on, and each copy is only good for 7 s.",
			"When the copy expires, who fetches the new one? Click the cache to choose. The newsroom accepts showing an expired score now and then, but to no more than 1 in 5 people."
		],
		scenario: "Traffic climbs to 15 screens and 4 comments per second. They are always the same 3 screens, and each copy in the cache is good for 7 s.",
		phases: ["Before the match", "Ball in play"],
		hints: [
			"Building a screen holds a database core for 1.5 s, and 5 requests per second arrive for the same screen. If everyone who misses the copy goes to the database, that is 7 or 8 building the same thing at the same time, and only if the database delivers in 1.5 s. With its cores busy it takes longer, and the pile grows.",
			"If one fetches it and the others wait, each one waiting takes 200 MB of server memory. That is 15 requests per second, and the wait runs past 2 s: the server gets to around 7 GB.",
			"If the others get the old one, nobody waits. But while the database builds the new one, everyone gets an expired score. Each comment holds a database core for about 0.4 s: with few cores, the new screen is left in line behind them."
		],
		lesson: {
			title: "The copy expires for everyone at once",
			body: "While the copy is good, the cache holds back the traffic. The moment it expires, the requests go straight through and all land on the database, to build the same thing: that is a cache stampede. Letting only one fetch it takes care of the database, and then the bill moves somewhere else. If the others wait, you pay in memory and in response time. If they get the old copy, nobody waits, and you pay with an out-of-date score. Neither is always the right one: it depends on what the customer would rather have, a wait or something a little old."
		}
	},
	rastreio: {
		title: "Where's my parcel",
		ask: "Get through Christmas week within the budget.",
		story: [
			"A delivery company is heading into Christmas week. Each customer looks up their own parcel, and the sorting centers write an update at every step of the package.",
			"Last Christmas tracking got slow, and a lot of people gave up waiting. This year the budget is tight, and a database costs double the catalog price.",
			"A replica is a copy of the database, and it also costs double. It only answers lookups: the updates all stay on the main database, and the lookups are split between the two in proportion to the cores of each."
		],
		scenario: "Traffic climbs to 14 lookups and 4 updates per second. The lookups arrive in batches of 5.",
		phases: ["Ordinary week", "Christmas week"],
		hints: [
			"Do the math for each part at the peak. The server handles 11 MB per second: 1.1 cores, so 1 is not enough. On the database, each lookup makes it read 2.4 MB, and 14 per second is 33.6 MB per second: 4.2 cores. Each update writes 1 MB, and 4 per second is 1 core. Together, 5.2: that does not fit in 4, and the 8-core database costs $720.",
			"With a replica there are two sums to do. The database keeps all of the updates plus its share of the lookups; the replica, only its share. The share follows the cores: with both the same size, half of the lookups go to each. That is why the size of each one matters: a database that is too small cannot handle the updates plus its share, and a replica that is too small leaves too many lookups on the database.",
			"A 4-core database and a 2-core replica: 4 out of every 6 lookups stay on the database, 2.8 cores, plus 1 for the updates. That is 3.8 out of 4, and the replica ends up with 1.4 out of 2. The same two machines swapped cost the same and do not pass: the 2-core database would get 1.4 of the lookups and 1 of the updates. Memory is plentiful on this sheet: for each part, the cheapest machine with those cores is the one from the Compute family."
		],
		lesson: {
			title: "A replica splits the reads, not the writes",
			body: "When the database can no longer keep up, a bigger machine is the simple way out. But the catalog moves in doubles: from 4 cores you jump to 8 and pay for all 8, even if you need a little over 5. A read replica lets you buy less. In exchange, it only reads: every write stays on the main database. So there are two sums to do. The main database has to handle all of the writes plus its share of the reads; the replica, only its share. Here the share follows the cores, and that is why swapping the two does not work and why adding replicas does not relieve the writes. In a real system you choose the split yourself: you can send all of the reads to the replicas and leave the main database with only the writes. And the copy reaches the replica a little late (replication lag): someone who has just written may read the old data for a moment."
		}
	},
	fechamento: {
		title: "Month-end close",
		ask: "Deliver the closing reports for as little as possible, even with one server down.",
		story: [
			"An online accounting system, used by accounting firms. All month the accountants post entries, and on the last business day everyone asks for the closing reports.",
			"Building a report is hard work for the database: it reads 8 MB to deliver 1. And a report takes up a lot: 1 GB of memory on each machine it goes through, while it is inside.",
			"At the last close the system refused reports all day. And today one server was down first thing in the morning: the whole close runs without it. Here cost weighs more than time."
		],
		scenario: "Before traffic starts, one server goes down and does not come back. It can be any of them: the design has to survive each one going down. At the close, traffic climbs to 3 reports and 2 entries per second.",
		phases: ["Morning", "Month-end close"],
		hints: [
			"During the test, watch the servers: the cores sit free most of the time, and memory fills up until one more report does not fit. Handling a report holds one core of the server for 0.1 s (1 MB, at 10 MB per second). The rest of the time the report waits for the database, and waiting takes no core: it takes memory. That is why a server with twice the cores and the same memory refuses the very same requests.",
			"The memory math: what arrives per second, times how long each one stays inside, times what each one takes. That is 3 reports per second, about 1.5 s inside the server (0.1 s being handled, 1 s for the database to build it, and the trip there and back over the wire) and 1 GB each: 4.5 GB, before any headroom for the peak. With one server down, whoever is left holds all of that. A 4 GB machine will not do.",
			"Three families have an 8 GB machine: compare the cores and the price of each. The database is a different case. It holds the reports too (3 per second, 1 s each: 3 GB, before headroom, and with 4 GB it refuses as well), but it works: 3 cores to build the reports and half a core more for the entries. It needs both."
		],
		lesson: {
			title: "Cores work, memory holds",
			body: "When a system refuses requests, the reflex is to buy cores. Here that does nothing: the server hardly works, it waits for the database, and each report waiting takes 1 GB. Doubling the cores does not take a single report out of memory. The memory math is a different one: what arrives per second, times the time inside, times what each request takes. And the machine family comes from the ratio between the two sums: compute has 1 GB per core, general has 2, memory has 4. Going up in size until you find the missing memory works, but it charges for cores that will sit idle: in the compute family it does not even fit the budget, and in the general one it fits, at a higher price. The server only holds, and comes out cheaper in the memory family. The database builds and holds at the same time, in the ratio of the general one. That is how machines are sold in the cloud: in general purpose, compute optimized and memory optimized families."
		}
	},
	rotas: {
		title: "Trucks leave at six",
		ask: "Have every route ready before the trucks leave, for as little as possible.",
		story: [
			"A drinks distributor supplies hundreds of bars and grocery stores. Every day each depot sends in the delivery list for the next day, and the system works out the route for each truck. Working out a route is heavy work.",
			"Almost all the lists arrive together, in the last hour before the cutoff. But nobody needs the route right away: the trucks only leave at six in the morning. That is why the queue is already on the sheet: the server writes the list down, answers that it got it, and the route is left for later.",
			"The database, where each finished route is kept, is already there too. What is left to decide is who takes the routes off the queue, and how big each machine needs to be. The budget is tight: here cost weighs far more than time."
		],
		scenario: "In the late afternoon 1.5 routes arrive per second. At 4 s the last hour before the cutoff begins: 15 per second, until 7 s. After that nothing else arrives. The test runs on until 36 s, which is when the trucks leave: a route that is not ready by then was left out.",
		phases: [
			"Afternoon",
			"Rush",
			"Overnight"
		],
		hints: [
			"Sized for the peak it would be 30 worker cores: 15 routes per second, 2 MB each, at 1 MB per second per core. Not even the three largest machines add up to that. But the queue holds what arrives: the workers do not have to keep up with the peak, only finish before 36 s.",
			"The workers are sized for the deadline: add up all the work (51 routes of 2 MB) and divide it by the time from the start of the last hour, at 4 s, until the trucks leave, at 36 s. The result is how many MB per second the workers have to handle, and each core handles 1. Round up: each route also takes a little more than the math says, on its way from the queue to the worker, and falling short means it does not finish.",
			"The server is the opposite: whoever sends the list is waiting for the answer, so it is sized for the peak, the MB per second of the last hour divided by what one core of the server handles. One machine is enough: a load balancer in front adds 0.4 s to every answer, and here no server goes down. The database, though, only gets what the workers finish, not what the depots send: check whether it really needs the size it came with."
		],
		lesson: {
			title: "Peak in front, deadline behind",
			body: "The queue splits the system into two paces. In front of it someone is waiting for the answer: the server has to be the size of the peak. Behind it nobody is waiting, and the math changes: it is all the work, divided by the time you have. That is how 4 worker cores do what, sized for the peak, would take 30. It has a name: load leveling. The database sits on the back side too: it only sees what the workers finish, at a steady pace, so it can be small. Too many workers do not help: the smallest database writes 2 routes per second, and with it, from the sixth worker core on, they just wait. With the smallest database, 5 cores or 8 leave the last route ready at the same moment. What you pay for the savings is delay: with 4 cores, the last route is ready about 25 s after it arrives. It only works when whoever asked can wait, and when the queue holds everything that piles up: here 51 routes arrive, and it has room for 80."
		}
	}
};
var advanced$1 = {
	laboratorio: { requests: {
		read: {
			one: "visit",
			many: "visits"
		},
		job: {
			one: "photo",
			many: "photos"
		}
	} },
	embarque: { requests: {
		read: {
			one: "lookup",
			many: "lookups"
		},
		write: {
			one: "check-in",
			many: "check-ins"
		}
	} },
	matricula: { requests: {
		static: {
			one: "form",
			many: "forms"
		},
		write: {
			one: "enrollment",
			many: "enrollments"
		}
	} },
	"ultimo-dia": { requests: {
		static: {
			one: "estimate",
			many: "estimates"
		},
		job: {
			one: "return",
			many: "returns"
		}
	} },
	deploy: { requests: {
		static: {
			one: "search",
			many: "searches"
		},
		job: {
			one: "checkout",
			many: "checkouts"
		}
	} },
	resultado: { requests: {
		static: {
			one: "page",
			many: "pages"
		},
		read: {
			one: "lookup",
			many: "lookups"
		}
	} },
	placar: { requests: {
		read: {
			one: "screen",
			many: "screens"
		},
		write: {
			one: "comment",
			many: "comments"
		}
	} },
	rastreio: { requests: {
		read: {
			one: "lookup",
			many: "lookups"
		},
		write: {
			one: "update",
			many: "updates"
		}
	} },
	fechamento: { requests: {
		read: {
			one: "report",
			many: "reports"
		},
		write: {
			one: "entry",
			many: "entries"
		}
	} },
	rotas: { requests: { job: {
		one: "route",
		many: "routes"
	} } }
};
var cases$1 = {
	encurtador: {
		title: "URL shortener",
		about: "Turn a long address into a short one, and send whoever opens the short one to the right place. Lots of reads, few writes.",
		requests: {
			read: {
				one: "redirect",
				many: "redirects"
			},
			write: {
				one: "new link",
				many: "new links"
			}
		},
		given: [
			["80 million", "new links per month"],
			["10 visits", "per link on average"],
			["2.6 million", "seconds per month"],
			["1 billion", "bytes in 1 GB"]
		],
		estimates: {
			writes: {
				question: "How many new links per second, on average?",
				unit: "per second",
				how: "New links per month ÷ seconds in a month (30 days × 86,400 seconds).",
				explain: "80 million a month ÷ (30 days × 86,400 seconds) is about 31 per second. Rounding to 30 is fine: what matters is the order of magnitude."
			},
			reads: {
				question: "And how many redirects per second?",
				unit: "per second",
				how: "New links per second × how many times each link is opened.",
				explain: "Each link is opened about 10 times, so it's 10 times the writes: about 300 per second. It's a read-heavy system, and that drives the design."
			},
			storage: {
				question: "How much space do 5 years of links take, counting about 500 bytes per link?",
				unit: "GB",
				how: "Links a month × 12 months × 5 years × bytes per link. At the end, turn bytes into GB.",
				explain: "80 million × 12 months × 5 years is 4.8 billion links. Times 500 bytes, about 2,400 GB (2.4 TB). It fits in one database: the problem here is traffic, not size."
			}
		}
	},
	notificacoes: {
		title: "Notifications",
		about: "Send alerts to millions of people's phones. Sending is slow, and now and then everything goes out at once.",
		requests: {
			read: {
				one: "lookup",
				many: "lookups"
			},
			job: {
				one: "alert",
				many: "alerts"
			}
		},
		given: [
			["5 million", "alerts per day"],
			["86,400", "seconds per day"],
			["1 billion", "bytes in 1 GB"]
		],
		estimates: {
			sends: {
				question: "How many alerts per second, on average?",
				unit: "per second",
				how: "Alerts a day ÷ seconds in a day.",
				explain: "5 million a day ÷ 86,400 seconds is about 58 per second. Rounding to 60 is fine: what matters is the order of magnitude."
			},
			campaign: {
				question: "How many per second for a campaign of 75,000 alerts in 5 minutes?",
				unit: "per second",
				how: "Alerts in the campaign ÷ how many seconds it lasts (5 minutes is 300 seconds).",
				explain: "75 thousand ÷ 300 seconds is 250 per second: more than four times the average. The system has to take that peak without being built for it all day long."
			},
			storage: {
				question: "How much space do 90 days of alerts take, counting about 200 bytes per alert?",
				unit: "GB",
				how: "Alerts a day × 90 days × bytes per alert. At the end, turn bytes into GB.",
				explain: "5 million × 90 days is 450 million alerts. Times 200 bytes, about 90 GB. It fits in one database: the problem here is the pace, not the size."
			}
		}
	},
	video: {
		title: "Video upload",
		about: "A video site: lots of people watching, some uploading. Watching is delivering a file; uploading is heavy work.",
		requests: {
			static: {
				one: "video",
				many: "videos"
			},
			read: {
				one: "page",
				many: "pages"
			},
			job: {
				one: "upload",
				many: "uploads"
			}
		},
		given: [
			["40 million", "views per day"],
			["1.3 million", "uploads per day"],
			["86,400", "seconds per day"],
			["1 million", "MB in 1 TB"]
		],
		estimates: {
			views: {
				question: "How many views per second, on average?",
				unit: "per second",
				how: "Views a day ÷ seconds in a day.",
				explain: "40 million a day ÷ 86,400 seconds is about 460 per second. That is what the site lives on: delivering files."
			},
			uploads: {
				question: "And how many videos uploaded per second?",
				unit: "per second",
				how: "Uploads a day ÷ seconds in a day.",
				explain: "1.3 million a day ÷ 86,400 is about 15 per second. That is 30 views for every upload, but each upload is far more work."
			},
			storage: {
				question: "How much space do the videos of one day take, counting about 50 MB per video?",
				unit: "TB",
				how: "Uploads a day × MB per video. At the end, turn MB into TB.",
				explain: "1.3 million × 50 MB is 65 million MB: about 65 TB a day. That does not fit in a database: the files live in separate storage, and the database keeps only the data about each video."
			}
		}
	},
	loja: {
		title: "Store on sale day",
		about: "An online store on the day of a big sale. Each kind of request takes its own path, and the last stage only works with every kind of part on the sheet.",
		requests: {},
		given: [
			["20 million", "lookups a day"],
			["3 times", "the normal traffic, on the biggest day of the year"],
			["2 million", "products, with 5 photos each"],
			["0.4 MB", "per photo"],
			["86,400", "seconds in a day"],
			["1 million", "MB in 1 TB"]
		],
		estimates: {
			reads: {
				question: "How many lookups per second on a normal day?",
				unit: "per second",
				how: "Lookups per day ÷ seconds in a day.",
				explain: "20 million a day ÷ 86,400 seconds comes to roughly 230 per second. That is an ordinary day, and nearly all of it is product pages and searches."
			},
			peak: {
				question: "And at the peak of the biggest day of the year?",
				unit: "per second",
				how: "The traffic of a normal day × 3.",
				explain: "Roughly 230 per second × 3 comes to nearly 700 per second. That is the number the system is sized for, and not the daily average."
			},
			photos: {
				question: "How much space do the photos of every product take?",
				unit: "TB",
				how: "Products × photos per product × MB per photo. At the end, convert MB to TB.",
				explain: "2 million × 5 × 0.4 MB comes to 4 million MB: about 4 TB. Files like these do not live in the database or go through a server on every visit: the CDN delivers them."
			}
		}
	},
	feed: {
		title: "Social feed",
		about: "The timeline of a social network. Each person reads their own, and a post by someone famous turns into an avalanche of deliveries.",
		requests: {
			read: {
				one: "read",
				many: "reads"
			},
			write: {
				one: "post",
				many: "posts"
			},
			job: {
				one: "delivery",
				many: "deliveries"
			}
		},
		given: [
			["35 million", "reads a day"],
			["100", "posts per second"],
			["250", "followers per person, on average"],
			["800,000", "followers on the famous account"],
			["1,000", "followers per delivery"],
			["86,400", "seconds in a day"]
		],
		estimates: {
			reads: {
				question: "How many timeline reads per second, on average?",
				unit: "per second",
				how: "Reads per day ÷ seconds in a day.",
				explain: "35 million a day ÷ 86,400 seconds comes to roughly 400 per second. And each one is different from the others: it is one person's timeline."
			},
			fanout: {
				question: "Each post shows up in the timeline of every follower of its author. How many timelines get a new post per second?",
				unit: "per second",
				how: "Posts per second × followers per person.",
				explain: "100 posts × 250 followers comes to 25 thousand timelines per second. Saving the post is one thing, but delivering it is 250 times more work. That is why delivery cannot sit in the path of the request."
			},
			famous: {
				question: "The famous account posts. How many deliveries does that create?",
				unit: "deliveries",
				how: "Followers of the account ÷ followers per delivery.",
				explain: "800 thousand ÷ 1,000 comes to 800 deliveries, all at once. On a normal day there are 25 per second: a single post is worth more than half a minute of normal traffic."
			}
		}
	},
	api: {
		title: "Public API",
		about: "A payments API that stores run by other companies call. The caller is a program, and programs insist: a customer with a bug and a slow card network show what that changes.",
		requests: {
			read: {
				one: "lookup",
				many: "lookups"
			},
			write: {
				one: "charge",
				many: "charges"
			}
		},
		given: [
			["9 million", "charges a day"],
			["86,400", "seconds in a day"],
			["0.002 s", "between one charge and the next from the looping store"],
			["4 s", "with the card network slow"]
		],
		estimates: {
			writes: {
				question: "How many charges per second, on average?",
				unit: "per second",
				how: "Charges per day ÷ seconds in a day.",
				explain: "9 million a day ÷ 86,400 seconds comes to roughly 104 per second. Rounding to 100 is enough. And each one only closes after the card network answers."
			},
			loop: {
				question: "One store's system gets stuck in a loop and sends a charge every 2 thousandths of a second. How many per second?",
				unit: "per second",
				how: "1 second ÷ the gap between two charges, in seconds (2 thousandths of a second are 0.002 s).",
				explain: "1 ÷ 0.002 comes to 500 per second: nearly five times the charges of all the other stores together. To serve that, the system would have to handle nearly six times as many charges, because of a single customer's bug."
			},
			backlog: {
				question: "The card network gets slow for 4 seconds. How many charges arrive in that time?",
				unit: "charges",
				how: "Charges per second × seconds with the network slow.",
				explain: "Roughly 104 per second × 4 seconds comes to about 420 charges. Those are the ones that arrive while the network is not answering right away: what happens to them depends on the design."
			}
		}
	}
};
var SIZES_EN = {
	1: {
		letter: "S",
		name: "small"
	},
	2: {
		letter: "M",
		name: "medium"
	},
	4: {
		letter: "L",
		name: "large"
	}
};
var TIERS_EN = {
	tutorial: {
		name: "Tutorial",
		about: "Build, connect, run the test and change the machine size."
	},
	junior: {
		name: "Junior",
		about: "Grow: several machines behind a load balancer, and room for one to fail."
	},
	pleno: {
		name: "Mid-level",
		about: "Take load off the bottleneck: cache, queue and CDN."
	},
	senior: {
		name: "Senior",
		about: "The database going down, the failures that come from outside and, last, the full design."
	}
};
/** O nível dentro de uma frase: "junior level", "mid level" (não "mid-level level"). */
var TIER_PHRASE = {
	tutorial: "tutorial",
	junior: "junior level",
	pleno: "mid level",
	senior: "senior level"
};
var en = {
	locale: "en",
	tag: "en",
	language: "English",
	meta: {
		title: "Drawn to Scale",
		description: "A system design game: build the architecture from parts, run a load test and see where it breaks."
	},
	format: format$1,
	pieces: pieces$1,
	pieceName: name$1,
	requests: {
		read: {
			one: "lookup",
			many: "lookups"
		},
		write: {
			one: "order",
			many: "orders"
		},
		static: {
			one: "photo",
			many: "photos"
		},
		job: {
			one: "invoice",
			many: "invoices"
		}
	},
	sizes: SIZES_EN,
	tiers: TIERS_EN,
	requirement: {
		label(req, requests) {
			switch (req.type) {
				case "success": return `${rate$1(req.min)} of ${req.kinds?.length ? req.kinds.map((k) => requests[k].many).join(" and ") : "requests"} served`;
				case "p95": return req.kinds?.length === 1 ? `95% of ${requests[req.kinds[0]].many} answered within ${seconds$1(req.max)}` : `95% of replies within ${seconds$1(req.max)}`;
				case "fresh": return `${rate$1(req.min)} of ${requests.read.many} up to date`;
				case "jobs": return req.min >= 1 ? `Every ${requests.job.one} done by the end` : `${rate$1(req.min)} of ${requests.job.many} done`;
				case "partner": return `Every ${requests.write.one} goes through the ${pieces$1.partner.name}`;
				case "budget": return `Cost at most ${money$1(req.max)} a month`;
			}
		},
		note: (req) => req.type === "budget" ? "cost of all parts on the sheet" : req.type === "fresh" ? "the rest can be expired copies" : req.type === "partner" ? "over a direct wire or through a circuit breaker" : null,
		value: (type, value) => requirementValue(format$1, type, value),
		summary: ({ type, value }) => type === "success" ? `${rate$1(value)} served` : type === "fresh" ? `${rate$1(value)} up to date` : requirementValue(format$1, type, value)
	},
	event: event$1,
	cause: cause$1,
	mark: mark$1,
	explain: explain$1,
	advise: advise$1,
	same(others) {
		if (others.length > 3) return `The same at ${others.length} other parts like it: ${others.reduce((sum, o) => sum + o.count, 0)} more in all.`;
		return `The same for ${format$1.list(others.map((o) => `${the$1(o.piece)} (${o.count})`))}.`;
	},
	idle: (nodes) => `${cap(format$1.list(nodes.map(the$1)))} didn't get a single request.`,
	unhelpful(item, design) {
		const N = The$1(design.nodes[item.node]);
		switch (item.why) {
			case "no-cut": return `${N} let all ${item.passed} requests through: in this test there was nobody to cut.`;
			case "no-hit": return `${N} only had the answer stored for ${item.hits} of ${item.of} requests: almost nothing repeats here.`;
			case "never-open": return `${N} never opened: the outside service didn't stall in this test.`;
			case "spare": return `${N} wasn't needed: run again without that part, the test served ${item.ok === item.with ? `the same ${item.ok} of ${item.total} requests` : `${item.ok} of ${item.total} requests, against ${item.with} with it on the sheet`}.`;
		}
	},
	notice(n) {
		switch (n.type) {
			case "wire-refused": return refusal$1(n.why);
			case "wire-moved": return `Users only know one address: the wire left ${n.from ? the$1(n.from) : "another part"} and went to ${the$1(n.to)}.`;
			case "none-left": return `No ${pieces$1[n.kind].name} left on this sheet.`;
			case "fixed": return many(n.piece) ? `${The$1(n.piece)} were already part of the design: you can move and rewire them, but not remove them.` : `${The$1(n.piece)} was already part of the design: you can move and rewire it, but not remove it.`;
			case "resized": {
				const spec = specOf({
					kind: n.piece.kind,
					size: n.size
				});
				return `${The$1(n.piece)} is now a ${SIZES_EN[n.size].name} machine: ${spec.slots} slots, ${money$1(spec.cost)} a month.`;
			}
			case "size-limit": return n.max ? `${The$1(n.piece)} is already the largest size there is.` : `${The$1(n.piece)} is already the smallest size.`;
			case "no-size": return "Only servers, databases and replicas come in sizes.";
			case "bad-link": return "This link doesn't lead to any sheet. The game opened as usual.";
			case "path-swapped": return n.count > 1 ? `The servers now ${n.direct ? "call the outside service directly" : "go through the breaker"}: the ${n.direct ? "wires to the breaker" : "direct wires"} are gone. A server uses one path only.` : `${cap(the$1(n.piece))} now ${n.direct ? "calls the outside service directly" : "goes through the breaker"}: the ${n.direct ? "wire to the breaker" : "direct wire"} is gone. A server uses one path only.`;
		}
	},
	levels: levels$1,
	cases: cases$1,
	advanced: advanced$1,
	bench: {
		region: "Load test",
		run: "Run test",
		pause: "Pause",
		resume: "Resume",
		again: "Watch again",
		spaceKey: "Space",
		playback: "Test playback",
		prevEvent: "Previous event",
		prevEventHint: "Previous event (left arrow)",
		nextEvent: "Next event",
		nextEventHint: "Next event (right arrow)",
		speed: "Speed",
		skip: "Skip to report",
		back: "Back to drawing",
		crash: "crash",
		fault: "fault",
		slow: "stall",
		bot: "bot",
		repeat: "repeated attempt",
		old: "expired copy",
		legend: "Request legend",
		request: "request",
		reply: "reply",
		error: "error"
	},
	voice: {
		passed: "Approved. The design met everything it needed to.",
		failed: "Rejected. The red notes show where requests were lost.",
		failedCost: (cost, max) => `Rejected. The site held up, but the design costs ${cost} and the budget is ${max}.`,
		failedTime: "Rejected. The red notes show where requests were left waiting.",
		failedOld: "Rejected. Too many answers came from an expired copy: the red note shows where.",
		started: "The test has started.",
		watched: (piece, passed) => `With trouble on ${the$1(piece)}, the design ${passed ? "held up" : "did not hold up"}.`,
		untouched: "Build the system and test it under load.",
		passedKeepGoing: "Approved. You can keep tweaking it to spend less.",
		ready: "When the drawing is ready, run the test."
	},
	board: {
		region: "Drawing sheet",
		tools: "Drawing tools",
		undo: "Undo",
		undoHint: "Undo (Ctrl+Z)",
		redo: "Redo",
		redoHint: "Redo (Ctrl+Shift+Z)",
		reset: "Start over",
		resetHint: "Go back to this sheet's original drawing",
		names: "Names",
		namesHint: "Show the parts under the name each service has on AWS, Google Cloud or Azure. Only the name changes.",
		namesPlain: "Default",
		namesTitle: "Part names",
		serverExample: plain$1.server.label,
		alias(kind) {
			const chosen = provider.get();
			if (!chosen || !aliasOf(kind, "en")) return null;
			return `The game's ${plain$1[kind].name}, under its ${PROVIDER_NAME[chosen]} name.`;
		},
		drawingOnly: "Drawing only",
		drawingOnlyHint: "Hide the names under the parts. They show up when you hover over or pick a part.",
		wire: (from, to) => `Connection from ${from} to ${to}`,
		cut: (from, to) => `Disconnect ${from} from ${to}`,
		linkRest: (count, kind) => {
			const [one, many] = kind === "worker" ? ["worker", "workers"] : ["server", "servers"];
			return count === 1 ? `Connect the other ${one} too` : `Connect the other ${count} ${many} too`;
		},
		cutSimilar: (others) => others === 1 ? "Remove this wire and the other one like it" : `Remove this wire and the other ${others} like it`,
		linkHint: "Tap the dot or drag a wire to another part.",
		choose: (name, count) => `${name} · ${count} ${count === 1 ? "option" : "options"}`,
		several: (key) => `Hold ${key} to pick several`,
		markedSeveral: (count, key) => `${count} picked: release ${key} to connect`,
		noTarget: (name) => `${name} · No connections available`,
		cancelLink: "Cancel",
		keyboard: "L to connect, arrows to choose, Enter to confirm and Esc to cancel.",
		candidate: (name) => `Connect to ${name}`,
		empty: ["Pick a part or drag it onto the sheet.", "Tap the dot and then another part, or drag a wire."]
	},
	notes: {
		brief: "Request and hints",
		report: "View report",
		detail: (name) => `Details for ${name}`,
		region: "Sheet notes",
		sheet: (number, total, tier) => `Sheet ${number} of ${total}, ${TIER_PHRASE[tier]}`,
		needs: "The design needs",
		met: "met",
		unmet: "not met",
		stampWord: (passed) => passed ? "APPROVED" : "REJECTED",
		revision: (n) => `revision ${n}`,
		stamp: (passed, n) => `Design ${passed ? "approved" : "rejected"} at revision ${n}.`,
		stage: (number, total) => `Interview, step ${number} of ${total}`,
		advanced: (number, total) => `Advanced mode, sheet ${number} of ${total}`
	},
	brief: {
		estimates: "The math",
		estimatesOpen: "Do the math",
		estimatesReview: "Review the math",
		estimatesOptional: "Optional, ungraded practice",
		estimatesProgress: (n, total) => `${n} of ${total} checked`,
		estimatesLead: "Use the figures to estimate the size of the system. This is ungraded practice.",
		estimatesGiven: "Figures",
		estimateHow: "How do I work this out?",
		estimateMargin: "Anything from half to twice the reference value counts.",
		estimateInvalid: "Enter a number.",
		check: "Check",
		estimateDone: "Back to the drawing",
		estimateOk: (answer) => `In range · ≈ ${answer}`,
		estimateOff: (answer) => `Out of range · ≈ ${answer}`,
		scenario: "In the test",
		hints: "Hints",
		askHint: "Ask for a hint",
		askAnother: "Ask for another hint",
		revisions: "Revisions",
		approved: "approved",
		rejected: "rejected",
		best: "best",
		bestRow: "Best",
		onSheet: "on the sheet",
		points: (points) => `score ${points}`,
		seeRevision: (n) => n === null ? "Open the drawing of your best approval on the sheet" : `Open the drawing of revision ${n} on the sheet`
	},
	detail: {
		close: "Close piece details",
		stock: (cost, left) => `${cost} a month each. ${left > 0 ? `${left} available on this sheet.` : "None left on this sheet."}`,
		made: "Requests made",
		received: "Received",
		refused: "Refused",
		lost: "Lost while down",
		answered: "Answered without going further",
		resent: "Sent again",
		again: "Were repeated attempts",
		same: "Asked for what another was fetching",
		old: "Served from an expired copy",
		longestLine: "Longest waiting line",
		fixed: "Already part of the design: can be moved and rewired, but not removed.",
		remove: "Remove part",
		size: "Machine size",
		sizeSlots: (slots) => `${slots} slots`,
		sizeNote: "A bigger machine handles more at once, without changing the drawing. But the price grows faster than the slots.",
		sizes: (entries) => `Sizes: ${format$1.list(entries)}.`
	},
	diary: {
		title: "Test log",
		watch: (piece) => `Failure on ${the$1(piece)}`,
		seek: "Jump to this moment"
	},
	report: {
		title: "What happened",
		allServed: (total) => `No requests were lost: all ${total} were served.`,
		overBudget: (cost, max) => `But the design costs ${cost} a month, and the budget is ${max}. What is left is finding what can be removed or made smaller without losing requests.`,
		lost: (lost, total) => `${lost} of ${total} requests ${lost === 1 ? "was" : "were"} lost.`,
		unfinished: "Every request was accepted, but not everything got done.",
		slow: (loss) => ({
			none: "But some of the replies took longer than the sheet allows.",
			tolerated: "The sheet allows that. What it doesn't allow is how long the replies took.",
			failed: "And some of the replies took longer than the sheet allows."
		})[loss],
		old: (loss) => ({
			none: "But more replies came from an expired copy than the sheet allows.",
			tolerated: "The sheet allows that. What it doesn't allow is so many expired copies.",
			failed: "And more replies came from an expired copy than the sheet allows."
		})[loss],
		tolerated: "That is within what the sheet allows: the design passed.",
		toleratedCase: "That is within what the sheet allows: the design held up in this test.",
		sameWay: "The way out is the same as above.",
		cases: (fault) => fault ? "The fault hits one server at a time, and the worst case counts." : "The test takes down one server at a time, and the worst case counts.",
		pick: "Pick one to watch.",
		caseResult: (passed) => passed ? "held up" : "did not hold up",
		worst: "worst",
		watch: "Watch this test",
		openSheet: (number) => `Open sheet ${number}`,
		nextStage: (number) => `Go to step ${number}`,
		caseDone: "Interview complete. This design answers the questions that usually come with this case.",
		bestScore: (points, n) => n === null ? `Your best score on this sheet is ${points}.` : `Your best score on this sheet is ${points}, in revision ${n}.`,
		isBestScore: "This is your best score on this sheet.",
		bestResult: (medal, cost, n) => {
			return `Your best result on this sheet: ${medal ? `${{
				gold: "gold medal",
				silver: "silver medal",
				bronze: "bronze medal"
			}[medal]}, ` : ""}at ${cost}${n === null ? "" : `, in revision ${n}`}.`;
		},
		seeBest: "See that drawing",
		promoted: (from, to) => `${cap(TIER_PHRASE[from])} complete. You've moved up to ${TIER_PHRASE[to]}.`,
		end: "That was the last sheet. The BreadNow design is delivered."
	},
	review: {
		title: (n) => n === null ? "Drawing of your best approval" : `Drawing of revision ${n}`,
		back: "Back to my drawing",
		keep: "Continue from this one"
	},
	parts: {
		title: "Parts",
		none: "No new parts on this sheet. You can change the size of the ones already on it.",
		left: (left, total) => `${left} of ${total}`,
		describe: (piece, left, total, cost) => `${piece}: ${left} of ${total} available, ${cost} each. Add to the sheet.`
	},
	piece: {
		down: "down",
		faulty: "broken",
		slow: "slow",
		breaker: {
			closed: "closed",
			open: "open",
			testing: "half-open"
		},
		cut: (n) => `cut ${n}`,
		load: (busy, slots, waiting) => `${busy} of ${slots} slots busy, ${waiting} waiting`,
		primary: "primary",
		empty: "empty",
		hits: (percent) => `${percent}% hits`,
		held: (n) => `${n} waiting`,
		queued: (n) => `${n} queued`,
		customers: "customers",
		outside: "outside",
		describe: (piece, down, size) => `${piece}${size > 1 ? `, ${SIZES_EN[size].name} machine` : ""}${down ? ", down" : ""}`
	},
	block: {
		region: "Title block",
		project: "Project",
		projectName: "BreadNow, bread delivery",
		sheet: "Sheet",
		of: (a, b) => `${a} of ${b}`,
		approved: "Approved",
		nav: "Sheets",
		previous: "Previous sheet",
		next: "Next sheet",
		nextLocked: "Get this sheet approved to open the next one",
		all: "Sheets",
		allHint: "See every sheet in the project",
		language: "Language",
		github: "The game's code on GitHub",
		linkedin: "Gustavo Aragão on LinkedIn",
		install: "Install",
		installHint: "Install the game as an app: it opens from your home screen and plays offline.",
		installIos: {
			title: "To install it on iPhone or iPad:",
			steps: [
				"In Safari, tap Share (the square with an arrow pointing up).",
				"Choose \"Add to Home Screen\".",
				"Tap \"Add\"."
			]
		},
		interview: "Interview",
		stage: "Step"
	},
	machines: {
		family: {
			general: "General",
			compute: "Compute",
			memory: "Memory"
		},
		spec: (vcpu, gb) => `${count(vcpu, "core", "cores")} and ${gb} GB of memory`,
		short: (vcpu, gb) => `${vcpu} · ${gb} GB`,
		pick: "Machine",
		pickKey: "cores · memory",
		pickNote: "More cores process more packets at the same time. More memory holds more packets inside the machine.",
		from: (cost) => `from ${cost}`,
		stock: (cost, left) => `From ${cost} a month, depending on the machine. ${left > 0 ? `${left} available on this sheet.` : "None left on this sheet."}`,
		facts(kind, m, packets) {
			const cores = count(m.vcpu, "core", "cores");
			const mbps = (speed) => `${format$1.number(speed * m.vcpu)} MB per second`;
			const memory = `It has ${m.gb} GB of memory.`;
			switch (kind) {
				case "server": return [`Handles ${mbps(SPEED.handle)}: ${SPEED.handle} per core, with ${cores}.`, `${memory} Each request takes up its share while it is in here, including while waiting for the database.`];
				case "db": return [`Reads ${mbps(SPEED.read)} and writes ${format$1.number(SPEED.write * m.vcpu)}: ${SPEED.read} and ${SPEED.write} per core, with ${cores}.`, memory];
				case "replica": return [
					`Reads ${mbps(SPEED.read)}: ${SPEED.read} per core, with ${cores}. It does not write: it only takes over the writes if the main database goes down.`,
					"Shares the reads with the database in proportion to the cores of each.",
					memory
				];
				case "worker": return [`Processes ${mbps(SPEED.job)} of tasks: ${SPEED.job} per core, with ${cores}.`, `${memory} Each task takes up its share until the result is saved to the database.`];
				case "cache": return packets.read ? [`Keeps up to ${format$1.number(Math.floor(memoryOf(m) / packets.read.mb))} answers: ${m.gb} GB of memory, ${format$1.number(packets.read.mb)} MB per answer.`] : [memory];
				default: return [];
			}
		},
		load: (busy, cores, memory) => `${busy} of ${count(cores, "core", "cores")} busy, memory at ${memory}%`,
		peakMemory: "Peak memory",
		memoryOf: (used, total) => `${format$1.number(used / 1e3)} GB of ${format$1.number(total / 1e3)} GB`,
		mb: (value) => `${format$1.number(value)} MB`,
		sheet: {
			open: "Spec sheet",
			title: "Spec sheet",
			lead: "In advanced mode you can do the math before testing. There are two sums, one for cores and one for memory.",
			rules: [
				"Cores: each core handles one packet at a time. Add up the MB per second coming in and divide by the speed of one core: the result is how many cores the part needs.",
				"Memory: every packet inside the machine takes up memory, whether it is being processed, waiting for a core or waiting for the database to answer. With no free memory, the machine refuses.",
				"Waiting for the database takes no core, only memory. That is why a slow database fills up the server memory.",
				"The math gives the minimum. At the peak, whatever is at its limit builds up a wait: leave headroom."
			],
			catalog: "Machines",
			columns: {
				machine: "Machine",
				cores: "Cores",
				memory: "Memory",
				cost: "Per month"
			},
			managed: "A database or a replica costs double on the same machine. The CDN, the load balancer and the queue have a fixed price. In the sums, 1 GB is 1,000 MB.",
			speeds: "What one core can handle",
			speed: {
				handle: "Server, handling a request",
				read: "Database or replica, on a read",
				write: "Database, on a write",
				job: "Worker (or a server with no queue), on a heavy task",
				lookup: "Cache, on a lookup"
			},
			perSecond: (mb) => `${format$1.number(mb)} MB/s`,
			close: "Close"
		},
		packets: {
			title: "The packets",
			columns: {
				kind: "Request",
				size: "Size",
				memory: "Memory",
				scan: "Database reads"
			},
			note: "Size is what takes up a core. Memory is what the packet takes up while it is inside a machine.",
			scan: "To build the answer, the database reads more than the answer weighs. That reading is what takes up its cores."
		},
		locked: "This machine is already bought: it cannot be swapped."
	},
	balance: {
		pick: "How it splits the requests",
		names: {
			round: "Round robin",
			weighted: "Weighted round robin",
			least: "Least connections"
		},
		short: {
			round: "round robin",
			weighted: "weighted",
			least: "least connections"
		},
		does: {
			round: "One request to each server, in order, whatever its size.",
			weighted: "Each server gets a share in proportion to the cores of its machine.",
			least: "Each request goes to the server with the fewest requests in progress."
		},
		note: "Switching costs nothing. Every new load balancer starts on round robin.",
		sheet: "The load balancer"
	},
	retry: {
		pick: "When the app gets no answer",
		names: {
			now: "Retry right away",
			never: "Don't retry",
			wait: "Wait longer each time"
		},
		short: {
			now: "retries right away",
			never: "doesn't retry",
			wait: "waits longer"
		},
		does: {
			now: "No answer, or an error: it sends the request again that same instant.",
			never: "It shows the error on the screen, and the person gets no answer.",
			wait: "It pauses before sending again. Each pause is twice the one before."
		},
		note: "Switching costs nothing. The app starts out retrying right away.",
		sheet: "The users' app",
		facts: ({ retry }) => retry ? [
			`The app waits ${seconds$1(retry.answer * 1e3)} for an answer`,
			`It makes up to ${retry.tries} attempts in all`,
			`The first pause, if any, is ${seconds$1(retry.pause * 1e3)}`,
			`The person gives up after ${seconds$1(retry.patience * 1e3)}`
		] : []
	},
	refill: {
		pick: "When the copy expires",
		names: REFILL_NAMES$1,
		short: {
			all: "all fetch",
			one: "one fetches",
			stale: "uses old copy"
		},
		does: {
			all: "Any request that finds no current copy goes to the database, even if another one already went.",
			one: "Only the first goes to the database. The others wait for the new copy to arrive.",
			stale: "Only the first goes to the database. Meanwhile, the others get the expired copy."
		},
		note: "Switching costs nothing. Every new cache starts with everyone fetching.",
		sheet: "The cache",
		facts: ({ expires }) => expires ? [`Each copy is good for ${seconds$1(expires * 1e3)}`] : []
	},
	score: {
		name: "Score",
		value: (points) => `${format$1.number(points)} ${points === 1 ? "point" : "points"}`,
		time: "Time",
		cost: "Cost",
		part: (value, limit, points, weight) => `${value} of ${limit}: ${format$1.number(points)} points, weighted ${format$1.number(weight * 100)}%`,
		brief: (time, cost, timeLimit, costLimit) => `Here an approved design gets a score: response time weighs ${format$1.number(time * 100)}% and cost ${format$1.number(cost * 100)}%. Each part is worth 0 to 100 points, counted from the limit (${timeLimit} and ${costLimit}): at the limit it is worth 0, at half of it 50.`
	},
	rank: {
		title: "Standings",
		place: (position, total) => `${ordinal(position)} of ${total}`,
		standing: (place) => `You are ${place}.`,
		medalNote: {
			gold: "Among the top 10% of scores.",
			silver: "Among the top 35% of scores.",
			bronze: "Approved. Raise your score to move up."
		},
		dropped: (was) => `You had the ${was.toLowerCase()}: someone sent a better solution.`,
		reference: (points) => `The game's reference solution scores ${points}. It doesn't compete.`,
		referenceName: "The game's reference",
		empty: "Nobody has sent a solution yet. The first score could be yours.",
		signIn: "Sign in and run the test to put your score in the standings.",
		notYet: "Get this sheet approved to put your score in the standings.",
		you: "you",
		hidden: "Drawings stay private here: only the scores show.",
		columns: {
			place: "Place",
			who: "Who",
			points: "Score",
			time: "Time",
			cost: "Cost"
		}
	},
	profile: {
		title: "Your solutions",
		open: "See your solutions",
		lead: "The best solution you sent for each sheet, and where it stands today.",
		advanced: "Advanced mode",
		sheets: "Sheets",
		cases: "Interviews",
		empty: "You haven't sent a solution yet. Get a sheet approved and it shows up here.",
		stale: "The sheet changed afterwards. Run the test again for it to count.",
		go: "Open the sheet",
		loading: "Loading your solutions…",
		failed: "Couldn't load your solutions right now."
	},
	medals: {
		name: {
			gold: "Gold medal",
			silver: "Silver medal",
			bronze: "Bronze medal"
		},
		goal: (success, cost) => success ? `${success} of requests served at ${cost} or less` : `a cost of ${cost} or less`,
		note: (medal, goal) => medal === "gold" ? `Gold takes ${goal}: the best we've found for this sheet.` : medal === "silver" ? `Gold takes ${goal}. You're close.` : `Gold takes ${goal}. Can you get close?`
	},
	share: {
		button: "Share",
		hint: "Share the game",
		title: "Share",
		copy: "Copy link",
		copied: "Copied!",
		linkedinNote: "LinkedIn opens with the post written: just publish. If it comes up empty, paste: the text is copied.",
		pasteOnLinkedin: "If the post comes up empty, paste: the text is already copied.",
		game: "Drawn to Scale: a system design game in the browser. Build the architecture from pieces and watch the requests flow through it.",
		result: ({ sheet, medal, success, cost, points }) => {
			if (points) return `I scored ${points} points on "${sheet}" in Drawn to Scale, a system design game. Can you beat it?`;
			const how = `${success} of requests served for ${cost} a month`;
			return medal ? `I got a ${medal} medal on "${sheet}" in Drawn to Scale, a system design game: ${how}. Can you beat it?` : `I passed "${sheet}" in Drawn to Scale, a system design game: ${how}. Can you beat it?`;
		},
		card: {
			served: (rate) => `${rate} of requests served`,
			perMonth: (money) => `${money} a month`,
			title: (sheet) => `${sheet}: passed in Drawn to Scale`,
			description: "A system design game in the browser: build the architecture from parts and see if it holds. Can you beat it?"
		}
	},
	support: {
		title: "Support the project",
		lead: "Enjoying it? The game is open source and free. If you'd like to send something to whoever made it, feel free.",
		pix: "Pix (Brazil):",
		copy: "Copy key",
		copied: "Copied",
		scan: "In Brazil? Scan the QR code with your bank app, or copy the Pix code and paste it there.",
		copyCode: "Copy Pix code",
		codeCopied: "Code copied",
		card: "Prefer a card? The payment page opens in a new tab.",
		link: "Support by card",
		cardHere: "Prefer a card? You can pay right here, without leaving the game."
	},
	donate: {
		title: "Support by card",
		lead: "Pick an amount. Stripe handles the payment: the game never sees or stores your card details.",
		currency: "Currency",
		currencies: {
			brl: "Brazilian real",
			usd: "US dollar"
		},
		amounts: "Amount",
		other: "Other amount",
		range: (min, max) => `From ${min} to ${max}, whole amounts only.`,
		next: (amount) => `Continue with ${amount}`,
		paying: (amount) => `Support of ${amount}`,
		change: "Change the amount",
		opening: "Opening the payment form…",
		doneTitle: "Thank you!",
		done: "The payment went through. Your support made the day of whoever made this game.",
		checking: "Checking the payment…",
		unpaid: "The payment doesn't show as completed. You can try again if you like.",
		retry: "Try again",
		close: "Close",
		elsewhere: "Open the payment page in a new tab",
		errors: {
			off: "Support by card is turned off at the moment.",
			"too-many": "Too many attempts in a short time. Wait a minute and try again.",
			blocked: "Stripe's form didn't load. An ad blocker may be stopping it: allow this site and try again.",
			failed: "Couldn't open the payment form right now. Try again in a moment."
		}
	},
	guide: {
		intro: "In the first two sheets, you’ll launch a bakery website and learn to handle three times the traffic.",
		how: "How to play",
		start: "Start tutorial",
		skip: "Skip tutorial",
		replay: "Replay tutorial",
		practice: "Practice on a copy without changing your project.",
		leave: "Return to project",
		finish: "Finish tutorial",
		part: (n) => `Tutorial · Sheet ${n}/2`,
		removeInPanel: "Try “Remove part” at the bottom of the details. You’ll bring the server back next.",
		text: {
			server: "Choose the Server from the parts tray. It will handle requests from your users.",
			move: "Drag Server A by its center to move it. You can also use the arrow keys.",
			remove: "Drag Server A to the trash that appears on the sheet. With a keyboard, select the part and press Delete.",
			undoPart: "Use the Undo arrow at the top of the sheet to bring the server back.",
			database: "Add the Database from the tray. The server will look up the menu there.",
			clientWire: "Tap the dot on Users, then Server A. With the keyboard, focus a part, press L, use the arrows and press Enter.",
			choose: "Choose a part outlined in green to finish the wire. Tap the background or press Esc to cancel.",
			noTarget: "No available part accepts this connection. Cancel and try another wire.",
			selectWire: "Select the wire to see how to disconnect two parts.",
			cut: "Use the × in the middle of the wire to disconnect it. Both parts stay on the sheet.",
			undoWire: "Use Undo to reconnect the wire. It also undoes moves and size changes.",
			dbWire: "Now drag from the dot on Server A to the Database. Two taps work here too.",
			run: "The path is complete. Choose “Run test” to try out the site.",
			watch: "Follow the dots. Solid dots are requests and hollow dots are replies. Check the report at the end.",
			report: "The report shows where requests were lost. Return to the drawing to fix the path.",
			next: "The site is live! Traffic triples on the next sheet. Can your server keep up?",
			testLoad: "Run a test with the small machine. Watch Server A during the peak.",
			peak: "Watch the slots on Server A. Once the queue fills up too, new requests get rejected.",
			budget: "The site met the service target but went over budget. Return to the drawing and compare machine prices.",
			smallDb: "The Database can handle this load at size S. Select it and switch to S to save money for the server.",
			bottleneck: "Server A rejected requests at the peak. Return to the drawing and look for the red mark.",
			inspect: "Select Server A on the sheet to compare machine sizes.",
			resize: "Choose M under “Machine size”. It gives you 6 slots instead of 3 and fits the budget.",
			retry: "Run the test again and compare the share of requests served with the target.",
			tryDesign: "You changed the design. Run a test to check capacity and cost.",
			adjust: "Check the report and budget. Adjust the wires or machine sizes and test again.",
			done: "Project approved! You can now build, test and fix a system. The next sheets are yours to solve."
		},
		close: "Close the details with the × in the corner to continue on the sheet."
	},
	invite: {
		locked: "You haven't unlocked this sheet yet, but the link works as an invitation.",
		about: "You can play just this one now. The others still open in order.",
		play: "Play this one now",
		start: "Start from the beginning",
		resume: "Pick up where I left off"
	},
	welcome: {
		hello: "Hi! Welcome to",
		lead: "A system design game. Each sheet brings a client's request: you build the architecture from parts, run a load test and find out where it breaks.",
		steps: [
			"Read the client’s request and the design requirements.",
			"Pick parts from the list or drag them onto the sheet. Tap the dot and then another part, or drag a wire.",
			"Run the test. Requests travel through the drawing, and the reviewer marks in red pencil where they were lost or kept waiting."
		],
		path: "Eleven sheets in four tiers, from tutorial to senior, plus classic interview cases. Stuck? Ask for a hint.",
		saved: "Your progress is saved in this browser.",
		signIn: "Signing in with GitHub is optional: it lets you see how others solved each sheet and keeps your progress in your account.",
		source: "The game is free and open source.",
		brands: "AWS, Google Cloud and Azure are trademarks of their owners: the game is not affiliated with any of them.",
		github: "See it on GitHub",
		start: "Start",
		again: "What is Drawn to Scale?"
	},
	intro: {
		skip: "Click or press any key to skip",
		skipTouch: "Tap to skip"
	},
	online: {
		title: "Solutions",
		open: "See solutions",
		signInLead: "Sign in to see how others solved each sheet and keep your progress in your account. Without signing in, the game is the same.",
		github: "Sign in with GitHub",
		sending: "Sending your solution to the gallery…",
		saved: "Your solution is in the gallery.",
		kept: "The gallery already has a solution of yours that costs the same or less.",
		failed: "Couldn't send it to the gallery right now. Your approval still counts here.",
		tooMany: "Too many submissions in a short time. Wait a minute and run it again.",
		costs: "What it cost",
		costsLead: (players, common) => `${count(players, "person has", "people have")} solved this sheet. The most common cost is ${common}.`,
		share: (percent) => `Your solution is among the cheapest ${percent}%.`,
		costsEmpty: "Nobody has solved this sheet yet. The first solution could be yours.",
		you: "you",
		gallery: "How they solved it",
		galleryOut: "Sign in and solve this sheet to see how others did it.",
		galleryLocked: "Solve this sheet to see how others did it.",
		galleryEmpty: "For now, there's only your solution.",
		people: (n) => count(n, "person", "people"),
		yours: "yours",
		signedAs: (name) => `Signed in as ${name}`,
		synced: "Your progress is saved to your account and carries over to any device.",
		signOut: "Sign out",
		loading: "Loading solutions…",
		loadFailed: "Couldn't load the solutions right now.",
		retry: "Try again",
		drafter: "Drawn by",
		why: "Sign in to save your progress and see how others solved it."
	},
	index: {
		close: "Close",
		tracks: "Tracks",
		project: "BreadNow",
		interviews: "Interviews",
		advanced: "Advanced mode",
		advancedTab: "Advanced",
		advancedAbout: "Build the system with machines from the catalogue. Your score combines cost and response time.",
		advancedLocked: (total, left) => {
			const rule = `Get all ${total} BreadNow sheets approved to unlock advanced mode.`;
			return left === total ? rule : `${rule} ${left} to go.`;
		},
		challenges: (n) => `${n} ${n === 1 ? "challenge" : "challenges"}`,
		progress: (n, total, stages) => `${n} of ${total} ${stages ? "stages " : ""}approved`,
		current: "Current",
		locked: "Locked. Show how to unlock",
		lockedUntil: (title) => `Get “${title}” approved first.`,
		approved: "Approved",
		pending: "Pending",
		search: "Search",
		scope: "Search all three tracks",
		placeholder: "Name or topic",
		cancel: "Cancel",
		examples: "Try a search",
		results: (n) => `${n} ${n === 1 ? "result" : "results"}`,
		noResults: "No sheets found. Try another name or topic.",
		filters: {
			all: "All",
			started: "In progress",
			new: "Not started",
			complete: "Completed"
		},
		filter: "Filter by progress",
		previous: "Previous page",
		next: "Next page",
		more: "More options",
		unlock: "Unlock every sheet",
		relock: "Go back to playing in order"
	}
};
// src/i18n/pt.ts
/**
* Português do Brasil: o idioma em que o jogo foi escrito.
*
* Os textos citam os números das peças direto de `SPECS` e `TIMING`, pra nunca
* ficarem diferentes do que o motor simula.
*/
var format = createFormat({
	tag: "pt-BR",
	money: (amount) => `R$ ${amount}`,
	and: "e"
});
var { money, seconds, rate } = format;
var { server, db, cache, queue, worker, lb, limiter, breaker, partner } = SPECS;
/** 2500 → "2,5 segundos" · 1000 → "1 segundo" */
function secs(ms) {
	const s = ms / 1e3;
	return `${format.number(s)} ${s === 1 ? "segundo" : "segundos"}`;
}
var plain = {
	client: {
		label: "Usuários",
		name: "Usuários",
		does: "Quem faz os pedidos. Só conhecem um endereço.",
		facts: () => [`Desistem se a resposta demorar mais de ${seconds(TIMING.patience)}`]
	},
	cdn: {
		label: "CDN",
		name: "CDN",
		does: "Fica entre os usuários e o sistema. Guarda cópia das fotos e repassa o resto pra origem.",
		facts: () => ["Responde foto repetida sem tocar nos servidores", "Na primeira vez de cada foto, busca na origem"]
	},
	lb: {
		label: "Balanceador",
		name: "Balanceador",
		does: "Recebe os pedidos e reveza entre os servidores ligados nele.",
		facts: () => [`Leva ${seconds(TIMING.detect)} pra perceber que um servidor caiu`, "Depois disso, para de mandar pedidos pra ele"]
	},
	server: {
		label: "Servidor",
		name: "Servidor",
		does: "Recebe o pedido, faz a parte dele e busca os dados em outra peça. Não guarda nada.",
		facts: (s) => [
			`Atende ${s.slots} pedidos por vez`,
			`Mais ${s.queue} esperam na fila, o resto é recusado`,
			"Fica com a vaga presa enquanto espera o banco"
		]
	},
	cache: {
		label: "Cache",
		name: "Cache",
		does: "Memória rápida ao lado do servidor. Responde na hora o que já foi perguntado antes.",
		facts: () => [`Guarda os ${cache.cap} itens mais recentes`, "Começa vazio e vai enchendo com o uso"]
	},
	db: {
		label: "Banco",
		name: "Banco de dados",
		does: "Guarda os dados. Toda leitura e toda gravação terminam aqui.",
		facts: (s) => [`Atende ${s.slots} operações por vez`, `Leitura leva ${seconds(db.readMs)}, gravação leva ${seconds(db.writeMs)}`]
	},
	replica: {
		label: "Réplica",
		name: "Réplica",
		does: "Cópia do banco principal. Divide as leituras com ele e assume se ele cair.",
		facts: (s) => [
			"Só tem os dados se o banco principal estiver ligado nela",
			`Atende ${s.slots} leituras por vez`,
			`Leva ${seconds(TIMING.failover)} pra assumir as gravações`
		]
	},
	queue: {
		label: "Fila",
		name: "Fila",
		does: "Guarda tarefas pra depois. O servidor deixa a tarefa e libera o cliente na hora.",
		facts: () => [`Cabem ${queue.cap} tarefas`, "Só esvazia se tiver worker puxando"]
	},
	worker: {
		label: "Worker",
		name: "Worker",
		does: "Puxa tarefas da fila e processa no ritmo dele. No fim, grava o resultado no banco.",
		facts: () => [`Processa ${worker.slots} tarefas por vez`, `Cada tarefa leva uns ${seconds(WORKER_TASK_MS)}, contando a gravação no banco`]
	},
	limiter: {
		label: "Limitador",
		name: "Limitador de taxa",
		does: "Fica na entrada e conta os pedidos de cada endereço. Quem manda demais leva erro ali mesmo, sem chegar aos servidores.",
		facts: () => [`Deixa passar ${limiter.cap} pedidos por segundo de cada endereço`, "Cliente de verdade manda pouco e passa sempre"]
	},
	breaker: {
		label: "Disjuntor",
		name: "Disjuntor",
		does: "Fica entre o servidor e um serviço de fora. Como o disjuntor do quadro de luz, desarma quando o serviço começa a falhar, pra não prender as vagas do servidor.",
		facts: () => [],
		states: {
			closed: {
				name: "Fechado",
				does: `as chamadas passam. Espera cada resposta por ${seconds(RESILIENCE.wait)}.`
			},
			open: {
				name: "Aberto",
				does: `com ${breaker.cap} falhas seguidas, desarma e devolve erro na hora por ${seconds(RESILIENCE.open)}.`
			},
			half: {
				name: "Meio aberto",
				does: "depois deixa um pedido passar, de teste. Voltou bem, fecha. Falhou, abre de novo."
			}
		},
		statesNote: "Os nomes vêm da elétrica: circuito fechado deixa passar, aberto corta."
	},
	partner: {
		label: "Parceiro",
		name: "Parceiro",
		does: "Um serviço de outra empresa, que o servidor chama antes de gravar a compra. Não é seu: não dá pra tirar nem trocar de tamanho.",
		facts: () => [`Responde em ${seconds(partner.work)} quando está bem`, `Quando trava, demora ${seconds(RESILIENCE.stall)}`]
	}
};
/** Com uma máscara de provedor escolhida, o nome de cada peça é o do serviço (ver provider.ts). */
var pieces = masked(plain, "pt");
var name = namer(pieces);
var GENDER = {
	client: "os",
	cdn: "a",
	lb: "o",
	server: "o",
	cache: "o",
	db: "o",
	replica: "a",
	queue: "a",
	worker: "o",
	limiter: "o",
	breaker: "o",
	partner: "o"
};
/**
* O nome dentro de uma frase. Com a máscara, a palavra do jogo vai na frente do nome do
* serviço ("o servidor EC2 A", "a fila SQS"): a frase continua concordando, e quem lê liga o
* conceito ao nome.
*/
function inPhrase(p) {
	const alias = aliasOf(p.kind, "pt");
	if (!alias || alias.whole) return name(p);
	return `${p.kind === "cdn" ? plain.cdn.label : plain[p.kind].label.toLowerCase()} ${name(p)}`;
}
/** "o Servidor A", "a Fila" */
var the = (p) => `${GENDER[p.kind]} ${inPhrase(p)}`;
/** "O Servidor A" */
var The = (p) => cap(the(p));
/** "do Servidor A", "da Fila" */
var ofThe = (p) => `d${GENDER[p.kind]} ${inPhrase(p)}`;
/** "no Servidor A", "na Fila" */
var inThe = (p) => `n${GENDER[p.kind]} ${inPhrase(p)}`;
/** "pro Servidor A", "pra Fila" */
function toThe(p) {
	const g = GENDER[p.kind];
	return `${g === "a" ? "pra" : g === "o" ? "pro" : "pros"} ${inPhrase(p)}`;
}
var NOT_DB = "Usuários não acessam o banco direto. Quem lê e grava é o servidor.";
var LB_ONLY = "O balanceador só distribui pedidos entre servidores.";
var CDN_ONLY = "A CDN só repassa pedidos pra um servidor ou balanceador.";
var CACHE_ALONE = "O cache não busca no banco sozinho. O servidor consulta o cache e, se não achar, vai ao banco.";
/** Só os pares em que a explicação ensina alguma coisa. Os outros ganham a frase genérica. */
var whyNot = {
	[pairKey("client", "db")]: NOT_DB,
	[pairKey("client", "replica")]: NOT_DB,
	[pairKey("client", "cache")]: "Usuários não consultam o cache direto. Quem consulta é o servidor.",
	[pairKey("client", "queue")]: "Usuários não escrevem na fila. O servidor recebe o pedido e deixa a tarefa lá.",
	[pairKey("client", "worker")]: "Usuários não falam com o worker. Ele só puxa tarefas da fila.",
	[pairKey("lb", "db")]: LB_ONLY,
	[pairKey("lb", "replica")]: LB_ONLY,
	[pairKey("lb", "cache")]: LB_ONLY,
	[pairKey("lb", "queue")]: LB_ONLY,
	[pairKey("lb", "worker")]: LB_ONLY,
	[pairKey("lb", "lb")]: "Um balanceador atrás do outro não ajuda aqui.",
	[pairKey("cdn", "db")]: CDN_ONLY,
	[pairKey("cdn", "replica")]: CDN_ONLY,
	[pairKey("cdn", "cache")]: CDN_ONLY,
	[pairKey("cdn", "queue")]: CDN_ONLY,
	[pairKey("cdn", "worker")]: CDN_ONLY,
	[pairKey("server", "server")]: "Servidores não chamam uns aos outros. Pra dividir os pedidos, coloque um balanceador na frente deles.",
	[pairKey("server", "worker")]: "O servidor não chama o worker. Ele deixa a tarefa na fila e o worker puxa de lá.",
	[pairKey("cache", "db")]: CACHE_ALONE,
	[pairKey("cache", "replica")]: CACHE_ALONE,
	[pairKey("db", "db")]: "Dois bancos principais não compartilham dados. Pra ter uma cópia, use uma réplica.",
	[pairKey("db", "queue")]: "A fila entrega tarefas pros workers. Quem grava no banco é o worker.",
	[pairKey("replica", "replica")]: "Réplica copia do banco principal, não de outra réplica.",
	[pairKey("client", "breaker")]: "O disjuntor não atende usuários. Ele fica entre o servidor e o serviço de fora.",
	[pairKey("client", "partner")]: "Os usuários não falam com o parceiro. Quem chama é o servidor.",
	[pairKey("lb", "breaker")]: LB_ONLY,
	[pairKey("lb", "partner")]: LB_ONLY,
	[pairKey("breaker", "db")]: "O disjuntor protege a chamada pro serviço de fora, não o banco."
};
function refusal(why) {
	switch (why.code) {
		case "self": return "Uma peça não se liga nela mesma.";
		case "missing": return "Peça não encontrada.";
		case "pair": return whyNot[pairKey(why.a, why.b)] ?? `${pieces[why.a].label} e ${pieces[why.b].label} não se ligam.`;
		case "duplicate": return "Essas peças já estão ligadas.";
		case "replica-fed": return "Essa réplica já copia de outro banco.";
		case "worker-fed": return "Esse worker já puxa tarefas de outra fila.";
	}
}
/** "das consultas", "dos acessos" */
var ofThePlural = (w) => `${w.female ? "das" : "dos"} ${w.many}`;
/** "as fotos", "os links" */
var thePlural = (w) => `${w.female ? "as" : "os"} ${w.many}`;
/** "atendidas", "atendidos"; "processada", "processado" */
var agree = (w, stem, plural = true) => `${stem}${w.female ? "a" : "o"}${plural ? "s" : ""}`;
function event(ev, design, { phases, requests }) {
	const at = (i) => design.nodes[i];
	switch (ev.code) {
		case "phase": return phases[ev.index] ? `${phases[ev.index]}.` : "";
		case "first-ok": return "A primeira resposta voltou pros usuários.";
		case "crash": return `${The(at(ev.node))} caiu.`;
		case "recover": return `${The(at(ev.node))} voltou ao ar.`;
		case "fault": return `${The(at(ev.node))} recebeu uma versão com defeito: continua no ar, mas responde erro na hora. Ninguém percebeu.`;
		case "fixed": return `${The(at(ev.node))} voltou pra versão boa.`;
		case "slow":
			if (ev.factor) return `${The(at(ev.node))} ficou ${format.number(ev.factor)} vezes mais lento. Ainda responde, mas cada ${requests.read.one} demora.`;
			return `${The(at(ev.node))} ficou lento: continua respondendo, mas leva ${seconds(RESILIENCE.stall)}.`;
		case "fast": return `${The(at(ev.node))} voltou a responder no tempo normal.`;
		case "tripped": return `${The(at(ev.node))} abriu: ${the(at(ev.of))} não responde a tempo, então ele passou a recusar na hora e as vagas dos servidores ficam livres.`;
		case "reset": return `${The(at(ev.node))} fechou de novo: o pedido de teste voltou bem.`;
		case "limiting": return `${The(at(ev.node))} começou a cortar o excesso do robô.`;
		case "lured": return `${The(at(ev.node))} está mandando pedidos a mais ${toThe(at(ev.to))}: quem devolve erro na hora fica com poucos pedidos em andamento e parece o mais livre.`;
		case "resend": return "Sem resposta, o aplicativo mandou de novo. O pedido antigo continua lá.";
		case "flood": return `Dos últimos ${ev.of} pedidos que chegaram ${inThe(at(ev.node))}, ${ev.again} eram repetição.`;
		case "refill": {
			const expired = `Uma cópia venceu ${inThe(at(ev.node))}`;
			if (ev.how === "all") return `${expired}, e ${ev.others + 1} pedidos foram ao banco buscar a mesma coisa.`;
			const [one, many] = ev.how === "one" ? ["outro esperou", "esperaram"] : ["outro recebeu a antiga", "receberam a antiga"];
			return `${expired}. Um pedido foi buscar a nova, e ${ev.others === 1 ? one : `${ev.others} ${many}`}.`;
		}
		case "detected": {
			const node = at(ev.node);
			if (ev.by.length === 1) return `${The(at(ev.by[0]))} percebeu a queda ${ofThe(node)} e parou de mandar pedidos pra lá.`;
			return `Os vizinhos perceberam a queda ${ofThe(node)} e pararam de mandar pedidos pra lá.`;
		}
		case "promoted": return `${The(at(ev.node))} assumiu o lugar do banco principal e passou a aceitar ${requests.write.many}.`;
		case "cache-warm": return at(ev.node).kind === "cdn" ? `${The(at(ev.node))} já guardou ${thePlural(requests.static)}: mais da metade ${requests.static.female ? "delas" : "deles"} nem chega aos servidores.` : `${The(at(ev.node))} esquentou: mais da metade ${ofThePlural(requests.read)} já nem chega ao banco.`;
		case "backlog": {
			const node = at(ev.node);
			return design.wires.some((w) => w.from === node.id) ? `${The(node)} está segurando as tarefas enquanto os workers trabalham.` : `${The(node)} está acumulando tarefas e não tem worker pra puxar.`;
		}
		case "drained": return `${The(at(ev.node))} zerou: os workers deram conta de tudo.`;
		case "traffic-end": return "O movimento acabou. Esperando as últimas respostas.";
		case "fail": return failure(ev, design);
	}
}
function failure(ev, design) {
	const node = design.nodes[ev.node];
	const N = The(node);
	switch (ev.reason) {
		case "no-entry": return "Os pedidos não têm pra onde ir: os usuários não estão ligados a nada.";
		case "no-db": return `${N} recebeu o pedido, mas não tem banco pra consultar.`;
		case "overload":
			if (node.kind === "server") return `${N} lotou: ${specOf(node).slots} vagas ocupadas e fila de espera cheia. Começou a recusar pedidos.`;
			return `${N} lotou: chega mais do que dá pra responder. Começou a recusar.`;
		case "memory": return `${N} ficou sem memória pra mais um pedido: os que estão lá dentro ocupam o resto. Começou a recusar.`;
		case "fault": return `${N} está com defeito: responde erro na hora.`;
		case "limited": return `${N} cortou um pedido: veio demais do mesmo endereço.`;
		case "breaker-open": return `${N} está aberto: recusa na hora, sem chamar o serviço de fora.`;
		case "breaker-timeout": return `${N} desistiu de esperar o serviço de fora.`;
		case "no-partner": return node.kind === "breaker" ? `${N} não está ligado em nenhum serviço de fora.` : `${N} precisa do serviço de fora pra gravar e não está ligado nele.`;
		case "down": return `Ainda chegam pedidos ${inThe(node)}, que está fora do ar. Esses se perdem.`;
		case "db-down": return `${N} ficou sem banco: o que estava ligado caiu.`;
		case "lb-empty": return `${N} não tem nenhum servidor ligado pra repassar os pedidos.`;
		case "lb-no-healthy": return `${N} não tem mais nenhum servidor no ar.`;
		case "cdn-no-origin": return `${N} não tem de onde buscar: falta ligar num servidor ou balanceador.`;
		case "replica-empty": return `${N} não tem os dados: não recebe cópia de nenhum banco.`;
		case "replica-readonly": return `${N} só aceita leitura.`;
		case "queue-full": return `${N} encheu e começou a recusar tarefas.`;
		case "timeout": return `Um usuário desistiu de esperar. A espera mais longa foi ${inThe(node)}.`;
		case "no-answer": return `O aplicativo desistiu de um pedido que ninguém respondeu a tempo. A espera mais longa foi ${inThe(node)}.`;
		case "worker-no-db": return `${N} terminou uma tarefa e não tem banco pra gravar o resultado.`;
		case "no-handler":
		case "job-stuck": return `${N} não conseguiu atender.`;
	}
}
function cause(c, design, requests) {
	const node = design.nodes[c.node];
	const N = The(node);
	const pedidos = count(c.count, "pedido", "pedidos");
	const job = requests.job;
	const notas = count(c.count, job.one, job.many);
	const one = c.count === 1;
	switch (c.reason) {
		case "no-entry": return `${cap(pedidos)} sem ter pra onde ir: os usuários não estão ligados a nenhuma peça.`;
		case "no-db": return `${N} recebeu ${pedidos} sem ter banco pra consultar.`;
		case "overload":
			if (c.tries !== void 0 && c.tries > 1) {
				const lost = `${cap(pedidos)} ${one ? "se perdeu" : "se perderam"} ${inThe(node)}: o aplicativo tentou de novo, e na última tentativa `;
				if (node.kind !== "server") return `${lost}ainda chegava mais do que dava pra responder.`;
				return c.behind === void 0 ? `${lost}as vagas estavam ocupadas e a fila de espera cheia.` : `${lost}as vagas estavam presas esperando ${the(design.nodes[c.behind])}.`;
			}
			if (node.kind === "server") return c.behind === void 0 ? `${N} recusou ${pedidos}: vagas ocupadas e fila de espera cheia.` : `${N} recusou ${pedidos}: as vagas estavam presas esperando ${the(design.nodes[c.behind])}.`;
			return `${N} recusou ${count(c.count, "operação", "operações")}: chegou mais do que dava pra responder.`;
		case "memory":
			if (c.copyAt !== void 0) return `${N} recusou ${pedidos}: a memória estava tomada por pedidos esperando a cópia nova ${ofThe(design.nodes[c.copyAt])}.`;
			return c.behind === void 0 ? `${N} recusou ${pedidos}: ${c.count === 1 ? "ele não cabia" : "eles não cabiam"} na memória.` : `${N} recusou ${pedidos}: a memória estava tomada por pedidos esperando ${the(design.nodes[c.behind])}.`;
		case "fault": return `${N} respondeu erro em ${pedidos}: estava com a versão com defeito.`;
		case "limited": return `${N} cortou ${pedidos}: vieram demais do mesmo endereço.`;
		case "breaker-open":
		case "breaker-timeout": {
			const open = c.reason === "breaker-open";
			if (c.tries !== void 0 && c.tries > 1) {
				const lost = `${cap(count(c.count, requests.write.one, requests.write.many))} ${one ? "se perdeu" : "se perderam"} ${inThe(node)}: o aplicativo tentou de novo, e na última tentativa `;
				return open ? `${lost}ele ainda estava aberto.` : `${lost}ele desistiu de esperar o serviço de fora.`;
			}
			return open ? `${N} recusou ${pedidos} na hora: estava aberto, protegendo os servidores.` : `${N} desistiu de esperar o serviço de fora em ${pedidos}.`;
		}
		case "no-partner": return `${N} não tinha como chamar o serviço de fora em ${pedidos}.`;
		case "down": return `${cap(pedidos)} ${c.count === 1 ? "foi mandado" : "foram mandados"} ${toThe(node)} depois da queda.`;
		case "db-down": return `${N} ficou sem banco em ${c.job ? notas : pedidos}: o que estava ligado caiu.`;
		case "lb-empty": return `${N} recebeu ${pedidos} sem ter servidor pra repassar.`;
		case "lb-no-healthy": return `${N} ficou sem servidor no ar em ${pedidos}.`;
		case "cdn-no-origin": return `${N} não tinha de onde buscar em ${pedidos}: falta ligar num servidor ou balanceador.`;
		case "replica-empty": return `${N} respondeu erro em ${count(c.count, requests.read.one, requests.read.many)}: não recebe cópia de nenhum banco.`;
		case "replica-readonly": return `${N} recusou ${count(c.count, "gravação", "gravações")}: só aceita leitura.`;
		case "queue-full": return `${N} recusou ${count(c.count, "tarefa", "tarefas")} porque estava cheia.`;
		case "timeout": return `${count(c.count, "usuário desistiu", "usuários desistiram")} depois de ${seconds(c.after ?? TIMING.patience)}. A espera mais longa foi ${inThe(node)}.`;
		case "no-answer": {
			const { after = TIMING.patience, tries = 1 } = c;
			const tried = tries === 1 ? `em ${seconds(after)}, e o aplicativo não tentou de novo` : `depois de ${tries} tentativas`;
			return `${cap(pedidos)} ${one ? "ficou" : "ficaram"} sem resposta ${tried}. A espera mais longa foi ${inThe(node)}.`;
		}
		case "old": return `${N} entregou ${count(c.count, requests.read.one, requests.read.many)} de uma cópia vencida.`;
		case "late": {
			const w = c.req.kinds?.length === 1 ? requests[c.req.kinds[0]] : {
				one: "resposta",
				many: "respostas"
			};
			return `${count(c.count, w.one, w.many)} ${one ? "demorou" : "demoraram"} mais de ${seconds(c.req.max)}. A espera mais longa foi ${inThe(node)}.`;
		}
		case "worker-no-db": return `${N} processou ${notas} e não tinha banco pra gravar o resultado.`;
		case "job-stuck": return node.kind === "queue" ? `${cap(notas)} ${one ? "ficou" : "ficaram"} ${inThe(node)} sem ser ${agree(job, "processad", !one)} até o fim.` : `${cap(notas)} ainda ${one ? "estava" : "estavam"} ${inThe(node)} quando o ensaio acabou.`;
		case "no-handler": return `${N} não soube atender ${pedidos}.`;
	}
}
function mark(c) {
	switch (c.reason) {
		case "no-entry": return "sem ligação";
		case "no-db": return "sem banco";
		case "overload": return c.tries !== void 0 && c.tries > 1 ? `${c.count} ${c.count === 1 ? "perdido" : "perdidos"} aqui` : `recusou ${c.count}`;
		case "memory": return `faltou memória: ${c.count}`;
		case "fault": return `defeito: ${c.count} com erro`;
		case "limited": return `cortou ${c.count}`;
		case "breaker-open": return c.tries !== void 0 && c.tries > 1 ? `${c.count} ${c.count === 1 ? "perdido" : "perdidos"} aqui` : `aberto: recusou ${c.count}`;
		case "breaker-timeout": return `${c.count} sem resposta`;
		case "no-partner": return "sem serviço de fora";
		case "down": return `${c.count} perdidos na queda`;
		case "db-down": return "ficou sem banco";
		case "lb-empty": return "sem servidores";
		case "lb-no-healthy": return "ninguém no ar";
		case "cdn-no-origin": return "sem origem";
		case "replica-empty": return "sem cópia dos dados";
		case "replica-readonly": return "só leitura";
		case "queue-full": return `cheia: recusou ${c.count}`;
		case "timeout": return `${c.count} desistiram aqui`;
		case "no-answer": return `${c.count} sem resposta`;
		case "old": return count(c.count, "cópia vencida", "cópias vencidas");
		case "late": return `${c.count} ${c.count === 1 ? "demorou" : "demoraram"} aqui`;
		case "worker-no-db": return "sem banco pra gravar";
		case "job-stuck": return `${c.count} ${c.count === 1 ? "parada" : "paradas"} aqui`;
		case "no-handler": return "não atende isso";
	}
}
/** O vizinho que tinha folga enquanto esta peça tinha fila. Sem nenhum, não diz nada. */
var beside = (c, design) => c.spare === void 0 ? "" : ` Enquanto isso, ${the(design.nodes[c.spare])} tinha núcleo livre.`;
/** De tudo o que chegou nesta peça, quanto era repetição. Quando é pouco, não diz nada. */
function repeated(c, design) {
	if (!c.waste) return "";
	const { kind, count: n, of } = c.waste;
	const out = ` De tudo o que chegou ${inThe(design.nodes[c.node])} (${count(of, "pedido", "pedidos")}), `;
	if (kind === "again") return `${out}${count(n, "era tentativa repetida", "eram tentativas repetidas")}: o aplicativo manda de novo, e a que ele largou continua na fila.`;
	return `${out}${count(n, "pedia", "pediam")} o que outro já estava buscando.`;
}
/**
* A memória encheu sem fila por núcleo: diz o que ocupava ela. Só o servidor espera outra peça;
* no banco, quem está lá dentro sem esperar núcleo está sendo atendido.
*/
function heldNotQueued(c, node) {
	if (c.cores === "short") return ` Nessas horas chegava mais trabalho do que os núcleos ${ofThe(node)} dão conta: os pedidos se acumulavam lá dentro até não caber mais nenhum.`;
	if (c.copyAt !== void 0) return ` Nessas horas quase ninguém esperava a vez num núcleo: os pedidos que enchiam a memória esperavam a cópia nova que um deles foi buscar no banco. Enquanto ela não chega, cada um continua ocupando a memória ${ofThe(node)}.`;
	if (c.cores !== "free" || c.behind !== void 0) return "";
	return ` Nessas horas quase ninguém esperava a vez num núcleo: os pedidos que enchiam a memória ${node.kind === "server" ? "já estavam sendo atendidos, ou aguardavam a resposta de outra peça" : "já estavam sendo atendidos"}.`;
}
/**
* Onde achar mais memória: na máquina de cima da mesma família e, sem pagar por núcleo, numa de
* outra família com os mesmos núcleos. Só diz o que existe no catálogo pra máquina desta peça.
* Vem com a pontuação, pra continuar a frase "precisa de mais memória, e não de mais núcleos".
*/
function roomier(node) {
	const mine = machineOf(node);
	const others = Object.values(MACHINES).filter((m) => m.gb > mine.gb);
	const up = others.some((m) => m.family === mine.family) ? ["um tamanho acima"] : [];
	const across = others.some((m) => m.vcpu === mine.vcpu) ? ["uma máquina de outra família com os mesmos núcleos e mais memória"] : [];
	const where = [...up, ...across].join(", ou ");
	return where ? `: ${where}` : ", e esta já é a máquina com mais memória do catálogo";
}
/** Os nomes da escolha do cache, como aparecem na tela: o laudo cita um deles. */
var REFILL_NAMES = {
	all: "Todos buscam",
	one: "Um busca, os outros esperam",
	stale: "Um busca, os outros recebem a antiga"
};
/** Parado no cache, esperando alguém trazer do banco a cópia nova. Consultar o cache é quase de graça: a espera ali é sempre essa. */
var awaitsCopy = (node) => node.kind === "cache" && chosen(node, "refill") !== "all";
var AWAITING = " Estavam parados no cache, esperando a cópia nova que um deles foi buscar no banco.";
/**
* A dica de cada causa: por que isso acontece, em poucas frases. Os números vêm do motor, e
* o texto muda com o desenho quando o desenho muda a explicação (tem réplica? tem worker?).
*/
function explain(c, design, scope) {
	const base = explainPiece(c, design, scope);
	if (c.behind === void 0) return base;
	const other = design.nodes[c.behind];
	const slot = `a vaga ${ofThe(design.nodes[c.node])}`;
	if (other.kind === "partner") return `${base} Enquanto isso, ${the(other)} estava lento, levando ${secs(RESILIENCE.stall)} pra responder: cada pedido que depende dele segura ${slot} esse tempo todo.`;
	if (c.reason === "memory") return `${base} Enquanto isso, ${the(other)} estava com todos os núcleos ocupados e com fila: cada pedido continua ocupando a memória ${ofThe(design.nodes[c.node])} até ${the(other)} responder.`;
	return `${base} Enquanto isso, ${the(other)} estava com todas as vagas ocupadas: cada pedido segura ${slot} até ${the(other)} responder.`;
}
/** O que aconteceu na peça da causa, sem olhar pras vizinhas. */
function explainPiece(c, design, scope) {
	const node = design.nodes[c.node];
	switch (c.reason) {
		case "no-entry": return "Todo pedido sai dos usuários por um fio. Sem nenhum fio saindo deles, o pedido se perde antes de chegar em qualquer peça.";
		case "no-db": return "Pra ler ou gravar dados, o servidor precisa de um banco ligado nele. Sem banco, ele responde com erro na hora.";
		case "overload": {
			const spec = specOf(node);
			if (!Number.isFinite(spec.slots) || !spec.queue) return "Chegou mais do que a peça consegue atender ao mesmo tempo. O que passa do limite é recusado na hora.";
			const what = node.kind === "server" ? "pedidos" : "operações";
			return `${The(node)} atende ${spec.slots} ${what} de cada vez e deixa mais ${spec.queue} na espera. O que chega com tudo isso ocupado é recusado na hora.`;
		}
		case "memory": return `${The(node)} tem ${format.number(machineOf(node).gb)} GB de memória, e cada pedido ocupa um pedaço dela enquanto está lá dentro, esperando ou sendo atendido. Quando o próximo não cabe, é recusado na hora.${heldNotQueued(c, node)}${beside(c, design)}${repeated(c, design)}`;
		case "fault": return `Uma versão com defeito foi publicada ${inThe(node)}: enquanto ela está lá, tudo que chega volta com erro na hora. A peça continua no ar e responde rápido, então os vizinhos não percebem nada e seguem mandando pedidos.`;
		case "limited": return `O limitador conta os pedidos de cada endereço: passou de ${SPECS.limiter.cap} por segundo, corta o resto na hora. É assim que ele segura um robô sem atrapalhar quem usa o site normalmente.`;
		case "breaker-open": return `O disjuntor abre depois de ${SPECS.breaker.cap} falhas seguidas do serviço de fora. Aberto, recusa na hora, sem chamar o serviço: o pedido falha, mas rápido, e o servidor não fica preso esperando. Passados ${secs(RESILIENCE.open)} ele fica meio aberto: deixa um pedido só passar, pra testar se o serviço voltou.`;
		case "breaker-timeout": return `O disjuntor espera o serviço de fora por ${secs(RESILIENCE.wait)} e desiste. Esses são os pedidos que ele ainda deixou passar: depois de ${SPECS.breaker.cap} desistências seguidas, ele abre.`;
		case "no-partner": return node.kind === "breaker" ? "O disjuntor fica no meio do caminho entre o servidor e o serviço de fora. Sem fio até o serviço, ele não tem pra quem repassar." : "Nesta prancha, gravar depende de um serviço de fora. Sem fio do servidor até ele (direto ou passando por um disjuntor), a gravação volta com erro.";
		case "down":
			if (c.stranded) return `${The(node)} caiu. Enquanto esteve fora do ar, quem manda os pedidos não tinha outro servidor pra onde mandar: eles continuaram indo ${toThe(node)}, e se perderam.`;
			return `Quando uma peça cai, o que estava dentro dela se perde. E os vizinhos levam ${secs(TIMING.detect)} pra perceber a queda: até lá, continuam mandando pedidos pra ela.`;
		case "db-down": {
			const data = dataOf(design, node);
			const stranger = data.standby && !data.heir ? data.standby : null;
			if (node.kind === "worker") {
				if (!data.primary && data.copy) return `O worker só termina uma tarefa quando grava o resultado no banco, e ${the(node)} está ligado só na réplica. Ela só aceita gravação depois que assume o lugar do banco principal.`;
				const tries = `O worker só termina uma tarefa quando grava o resultado no banco. Com o banco fora do ar, ele tenta ${TIMING.attempts} vezes e desiste.`;
				return stranger ? `${tries} ${The(stranger)} assume o lugar do banco, mas ${the(node)} não está ligado nela.` : tries;
			}
			if (!data.primary) return `Gravação só entra pelo banco principal, e ${the(node)} está ligado só na réplica. Ela responde leitura, mas não aceita gravar.`;
			if (data.heir) return `Depois que ${the(node)} percebe a queda do banco, as leituras vão pra réplica. As gravações só voltam quando ela assume o lugar do principal, ${secs(TIMING.failover)} depois da queda. Nesse intervalo, cada gravação volta com erro.`;
			if (stranger) return `Quando o banco cai, quem assume o lugar dele é ${the(stranger)}, e ${the(node)} não está ligado nela: fica sem ter onde gravar.`;
			return `Depois que ${the(node)} percebe a queda do banco, não tem outro pra usar: responde com erro na hora, até o banco voltar.`;
		}
		case "lb-empty": return "O balanceador não atende nada sozinho: só repassa pros servidores ligados nele. Sem nenhum servidor, todo pedido volta com erro.";
		case "lb-no-healthy": return "Todos os servidores ligados no balanceador estavam fora do ar ao mesmo tempo. Sem nenhum no ar, ele recusa o que chega até um deles voltar.";
		case "cdn-no-origin": return "A CDN só guarda arquivos. O que ela ainda não guardou, e todo pedido que não é arquivo, ela busca na origem: um servidor ou balanceador ligado nela. Sem origem no ar, o pedido volta com erro.";
		case "replica-empty": return "A réplica é uma cópia: os dados chegam pelo fio que vem do banco principal. Sem esse fio ela está vazia, e toda leitura volta com erro.";
		case "replica-readonly": return "A réplica só responde leitura. Gravar é com o banco principal, a não ser que ele caia e ela assuma o lugar dele.";
		case "queue-full": return `A fila guarda até ${queue.cap} tarefas. Quando elas chegam mais rápido do que os workers puxam, a fila enche e recusa as que vierem.`;
		case "timeout":
		case "no-answer": {
			const { after = TIMING.patience } = c;
			const wait = c.reason === "timeout" ? `Cada usuário espera ${secs(after)} pela resposta e desiste.` : `O aplicativo espera cada tentativa por ${secs(after)}.`;
			const waited = c.after === void 0 || c.tries === 1 ? " Nenhuma peça recusou esses pedidos: eles ficaram na espera, e foi aqui que passaram mais tempo." : " Ninguém recusou a última tentativa: ela ficou na espera. Somando todas, foi aqui que o pedido passou mais tempo.";
			return `${wait}${c.waste ? "" : waited}${awaitsCopy(node) ? AWAITING : ""}${beside(c, design)}${repeated(c, design)}`;
		}
		case "old": return "Quando a cópia vence, um pedido vai buscar a nova, e até ela ficar pronta os outros recebem a antiga. Quanto mais o banco demora pra montar, mais gente recebe cópia vencida.";
		case "late": {
			const out = `Os pedidos foram atendidos, mas a resposta passou dos ${seconds(c.req.max)} que a prancha pede, e foi aqui que eles ficaram mais tempo.`;
			if (awaitsCopy(node)) return `${out}${AWAITING}`;
			if (c.waste) return `${out}${beside(c, design)}${repeated(c, design)}`;
			if (scope.machines && usesMachine(node.kind)) {
				const { vcpu } = machineOf(node);
				return `${out} ${vcpu === 1 ? "É um núcleo só, que cuida de um pedido por vez: com ele ocupado" : `São ${vcpu} núcleos, e cada um cuida de um pedido por vez: com todos ocupados`}, quem chega espera.${beside(c, design)}`;
			}
			const { slots } = specOf(node);
			return Number.isFinite(slots) ? `${out} ${The(node)} atende ${slots} de cada vez: com as vagas ocupadas, quem chega espera.` : out;
		}
		case "worker-no-db": return `O worker só termina uma tarefa quando grava o resultado num banco. Sem banco ligado nele, ele tenta ${TIMING.attempts} vezes e desiste: o trabalho se perde.`;
		case "job-stuck":
			if (node.kind !== "queue") return "A tarefa foi aceita, mas ainda estava sendo processada quando o ensaio acabou. Chegou mais trabalho do que dava pra terminar a tempo.";
			return design.wires.some((w) => w.from === node.id) ? `As tarefas entraram na fila mais rápido do que os workers deram conta. ${scope.machines ? "Cada worker processa uma tarefa por núcleo de cada vez" : `Cada worker faz ${worker.slots} de cada vez e leva uns ${secs(WORKER_TASK_MS)} em cada uma, contando a gravação no banco`}: o que sobrou na fila no fim do ensaio não foi processado.` : "A fila só guarda as tarefas: quem processa são os workers ligados nela. Sem nenhum worker, elas ficam paradas até o fim.";
		case "no-handler": return "Essa peça não sabe o que fazer com esse tipo de pedido.";
	}
}
/** O aviso sobre as saídas do conselho que a prancha não tem: se vêm mais adiante, ou se não vêm. */
function missing(items, scope) {
	const kinds = (reach) => items.filter((item) => item !== "resize" && scope.has(item) === reach);
	const names = (list) => cap(format.list(list.map((kind) => the({
		kind,
		tag: ""
	}))));
	const later = kinds("later");
	const never = kinds("never");
	const size = items.includes("resize") ? scope.has("resize") : "here";
	const out = [];
	if (later.length) {
		const one = later.length === 1;
		out.push(`${names(later)} ${one ? "não está" : "não estão"} nesta prancha. Mais adiante no jogo aparecem situações em que você vai poder usar ${one ? "essa peça" : "essas peças"}.`);
	}
	if (never.length) out.push(`${names(never)} ${never.length === 1 ? "não está" : "não estão"} entre as peças desta prancha.`);
	if (size === "later") out.push("Trocar o tamanho da máquina é algo que entra mais adiante no jogo.");
	if (size === "never") out.push("Nesta prancha não dá pra trocar o tamanho das máquinas.");
	return out.join(" ");
}
/** Falta força num servidor que já veio comprado: só dá pra mudar o quanto chega nele. */
var SHARE_LOAD = "Esta máquina já está comprada, e não dá pra trocar. Pra evitar, divida os pedidos dela com mais servidores atrás de um balanceador, ou com servidores maiores.";
/**
* O servidor chama direto um serviço de fora que fica lento no ensaio, numa prancha em que o
* aplicativo tenta de novo. Aí a espera se espalha: o que ficou pra depois volta quando o serviço
* já melhorou, e a conta de quem segurava cada pedido não acha mais ninguém. O desenho mostra o
* que ela não vê, e o conselho dá o nome da peça.
*/
function outsideDirectly(node, design, scope) {
	const direct = design.wires.some((w) => w.from === node.id && design.nodes.find((n) => n.id === w.to)?.kind === "partner");
	if (scope.tries === void 0 || !scope.stalls || !direct) return "";
	return " E aqui o servidor chama direto o serviço de fora, que fica lento no ensaio: um disjuntor entre os dois desiste cedo e devolve a vaga.";
}
/** Um servidor sem vaga: ou ganha mais vagas, ou perde trabalho. O que tirar dele depende do que o ensaio manda. */
function relieveServer(node, design, scope) {
	const needs = node.locked ? ["lb"] : ["resize", "lb"];
	const less = [];
	const guard = outsideDirectly(node, design, scope);
	if (guard) needs.push("breaker");
	if (scope.sends("read") && worth("cache", node, design, scope)) {
		needs.push("cache");
		less.push("um cache responde as leituras repetidas sem ir ao banco");
	}
	if (scope.sends("static") && worth("cdn", node, design, scope)) {
		needs.push("cdn");
		less.push("uma CDN entrega os arquivos sem passar pelo servidor");
	}
	if (scope.sends("job") && worth("queue", node, design, scope)) {
		needs.push("queue", "worker");
		less.push("uma fila com workers tira as tarefas pesadas de dentro dele");
	}
	if (scope.flooded && worth("limiter", node, design, scope)) {
		needs.push("limiter");
		less.push("um limitador corta o excesso de pedidos de um mesmo endereço antes de chegarem nele");
	}
	if (!node.locked && scope.has("resize") !== "here" && !scope.room("server")) {
		const stuck = "Não há como dar mais vagas: todos os servidores desta prancha já estão na folha.";
		return {
			fix: `${less.length ? `${stuck} Pra evitar, tire trabalho dele: ${format.list(less)}.` : `${stuck} Olhe o que está segurando as vagas dele: um pedido que espera outra peça responder ocupa a vaga o tempo todo.`}${guard}`,
			needs: needs.filter((n) => n !== "resize" && n !== "lb")
		};
	}
	const more = node.locked ? SHARE_LOAD : `Pra evitar, dá pra dar mais ${scope.machines ? "núcleos" : "vagas"} ao servidor: uma máquina maior, ou mais servidores atrás de um balanceador.`;
	return {
		fix: `${less.length ? `${more} Também ajuda tirar trabalho dele: ${format.list(less)}.` : more}${guard}`,
		needs
	};
}
/** O que tira leitura do banco. Sem leitura no ensaio, nada disso serve. */
function fewerReads(node, design, scope) {
	if (!scope.sends("read")) return {
		ways: [],
		needs: []
	};
	const useful = [["cache", "um cache responde as leituras repetidas sem chegar nele"], ["replica", "uma réplica divide as leituras com o banco principal"]].filter(([kind]) => worth(kind, node, design, scope));
	if (helped(design, node, "replica") && scope.room("replica")) useful.push(["replica", "mais uma réplica recebe parte das leituras"]);
	return {
		ways: useful.map(([, way]) => way),
		needs: useful.map(([kind]) => kind)
	};
}
/**
* O banco cheio, e a saída escolhida pelo que mais chegava nele: diz a fatia e a peça que
* resolve ela. Sem saída que sirva na prancha, não diz nada, e fica o conselho geral.
*/
function relieveData(load, node, design, scope) {
	const pick = reliefFor(load, node, design, scope);
	if (!pick) return null;
	const tenth = inTen(pick.count, pick.of);
	const share = `Do que ${the(node)} recebeu nessa hora, ${tenth === 10 ? "quase todos os pedidos" : `${tenth} de cada 10 pedidos`}`;
	const bigger = !node.locked && scope.has("resize") === "here" ? ` Uma máquina maior ${inThe(node)} também dá mais vagas.` : "";
	const fresh = `${share} eram leituras novas, que ninguém tinha feito antes: resposta guardada não serve pra elas.`;
	switch (pick.remedy) {
		case "limiter": return {
			fix: `${share} vinham de robô. Pra evitar, um limitador corta o excesso de pedidos de um mesmo endereço antes de chegarem nos servidores.`,
			needs: ["limiter"]
		};
		case "cache": return {
			fix: `${share} eram leituras que alguém já tinha feito antes. Pra evitar, um cache guarda a resposta e entrega essas leituras sem chegar ${inThe(node)}.${bigger}`,
			needs: ["cache"]
		};
		case "replica": return {
			fix: `${fresh} Pra evitar, uma réplica divide as leituras com o banco principal.${bigger}`,
			needs: ["replica"]
		};
		case "another-replica": return {
			fix: `${fresh} Pra evitar, mais uma réplica recebe parte das leituras.${bigger}`,
			needs: ["replica"]
		};
	}
}
/** Muito do que chega é repetição: mandar menos vem antes de comprar máquina pra atender tudo aquilo. */
function repeatLess({ kind, short }, node, design) {
	const more = short ? " Mesmo assim esta peça vai precisar de mais núcleos: nem sem as repetições ela daria conta." : "";
	if (kind === "again") return `Pra evitar, o aplicativo precisa insistir menos: clique nos usuários pra escolher o que ele faz quando fica sem resposta.${more || " Mais núcleos sem isso só atendem mais repetição."}`;
	return helped(design, node, "cache") ? `Pra evitar, só um pedido precisa ir ao banco: clique no cache pra escolher quem busca a cópia nova quando a antiga vence.${more}` : `Pra evitar, um cache guarda o que o banco montou e entrega a mesma cópia pra todo mundo, em vez de montar de novo a cada pedido.${more}`;
}
/**
* O disjuntor cortou numa prancha em que o aplicativo pode tentar de novo: aí a perda tem saída,
* e qual é depende do que o aplicativo está fazendo. Sem essa escolha na prancha, não diz nada.
*/
function tryLater(design, scope) {
	if (!scope.tries) return null;
	const how = chosen(design.nodes.find((n) => n.kind === "client") ?? {}, "retry");
	const wave = "As tentativas adiadas voltam juntas quando o disjuntor fecha: os servidores precisam de folga pra essa onda.";
	if (how === "never") return `O aplicativo mostrou o erro e não tentou de novo. Pra evitar, clique nos usuários e escolha tentar de novo depois de uma pausa: uma das tentativas pode chegar com o disjuntor já fechado. ${wave}`;
	if (how === "now") return `O aplicativo tentou de novo na hora, e as ${scope.tries} tentativas acabaram antes de o disjuntor fechar de novo. Pra evitar, clique nos usuários e escolha esperar entre uma tentativa e outra. ${wave}`;
	return `Não dá pra zerar: mesmo com as pausas, as ${scope.tries} tentativas destes pedidos acabaram antes de o disjuntor fechar de novo.`;
}
/**
* O conselho de cada causa: o que evitaria aquilo. Fala só do que serve na situação (não
* sugere fila onde não tem tarefa pesada) e diz a verdade quando não dá pra zerar a perda.
*/
function advise(c, design, scope) {
	const node = design.nodes[c.node];
	if (c.behind !== void 0) {
		const other = advise({
			reason: "overload",
			node: c.behind,
			count: c.count,
			job: false,
			...c.load ? { load: c.load } : {}
		}, design, scope);
		return c.reason === "memory" ? {
			...other,
			fix: `${other.fix} Se as recusas continuarem depois disso, é a memória ${ofThe(node)} que é pouca pro que chega.`
		} : other;
	}
	const say = (fix, needs = []) => ({
		fix,
		note: missing(needs, scope)
	});
	const unavoidable = "Não dá pra zerar: a queda sempre leva o que estava dentro da peça.";
	if (c.waste) return say(repeatLess(c.waste, node, design), c.waste.kind === "same" ? ["cache"] : []);
	if (c.spare !== void 0) {
		const split = "Pra evitar, dá pra usar a folga que já existe antes de pôr mais máquina: o quanto cada servidor recebe depende de como o balanceador distribui os pedidos.";
		return say(node.locked ? split : `${split} Se não bastar, este servidor precisa de mais núcleos.`);
	}
	switch (c.reason) {
		case "no-entry": return say("Pra evitar, puxe um fio dos usuários até a peça que vai receber os pedidos.");
		case "no-db": return say("Pra evitar, puxe um fio do servidor até um banco.", ["db"]);
		case "old": return say("Pra diminuir, a cópia nova precisa ficar pronta antes: com mais núcleos, o banco monta ela sem deixar na fila. Outra saída é clicar no cache e fazer os outros esperarem: nenhuma resposta sai vencida, mas a espera custa tempo e memória do servidor.");
		case "overload":
		case "timeout":
		case "no-answer":
		case "late":
			if (awaitsCopy(node)) {
				const sooner = "Pra evitar, a cópia nova precisa ficar pronta antes: com mais núcleos, o banco monta ela sem deixar na fila.";
				return say(chosen(node, "refill") === "stale" ? sooner : `${sooner} Outra saída é clicar no cache e deixar os outros receberem a antiga enquanto isso.`);
			}
			if (c.reason === "no-answer" && c.tries === 1 && node.kind === "db") return say("Pra evitar, uma tentativa só não basta: quem chega com o banco lento fica sem resposta. Clique nos usuários pra escolher o que o aplicativo faz nessa hora.");
			if (node.kind === "server") {
				const { fix, needs } = relieveServer(node, design, scope);
				return say(fix, needs);
			}
			if (node.kind === "db" || node.kind === "replica") {
				const relief = c.load && relieveData(c.load, node, design, scope);
				if (relief) return say(relief.fix, relief.needs);
				const { ways, needs } = fewerReads(node, design, scope);
				return say(`Pra evitar, dá pra aliviar o banco: ${format.list([`uma máquina maior tem mais ${scope.machines ? "núcleos" : "vagas"}`, ...ways])}.`, ["resize", ...needs]);
			}
			if (node.kind === "partner") return say("O serviço de fora não é seu: não dá pra deixar ele mais rápido. Um disjuntor entre o servidor e ele desiste cedo e, depois de algumas falhas, para de chamar: o erro vem rápido e os servidores ficam livres pro resto.", ["breaker"]);
			return say(`Pra evitar, essa parte do desenho precisa de menos espera: mais ${scope.machines ? "núcleos" : "vagas"}, ou menos pedidos chegando nela.`);
		case "memory": {
			const more = machineOf(node).family === "memory" ? "mais memória (uma máquina maior)" : "mais memória (uma máquina maior, ou da família Memória)";
			if (node.kind === "server") {
				if (node.locked) return say(SHARE_LOAD, ["lb"]);
				if (c.cores === "free") {
					const fix = `Pra evitar, o servidor precisa de mais memória, e não de mais núcleos${roomier(node)}.`;
					const swap = c.copyAt === void 0 ? "" : ` Ou clique no cache e escolha "${REFILL_NAMES.stale}": aí ninguém espera, e o que se paga é resposta vencida.`;
					return scope.room("server") ? say(`${fix} Mais servidores dividindo os pedidos com ele, atrás de um balanceador, também ajudam.${swap}`, ["lb"]) : say(`${fix}${swap}`);
				}
				return say(`Pra evitar, o servidor precisa de ${more}, de mais núcleos, pra que os pedidos saiam antes de encher, ou de mais servidores dividindo os pedidos com ele, atrás de um balanceador.`, ["lb"]);
			}
			const { ways, needs } = fewerReads(node, design, scope);
			const piece = the({
				kind: node.kind,
				tag: ""
			}).toLowerCase();
			const fewer = ways.length ? ` Também ajuda chegar menos leitura: ${format.list(ways)}.` : "";
			if (c.cores === "short") return say(`Pra evitar, ${piece} precisa de mais núcleos, pra que os pedidos saiam antes de a memória encher: uma máquina maior traz as duas coisas. Só mais memória troca a recusa por espera.${fewer}`, needs);
			if (c.cores === "free") return say(`Pra evitar, ${piece} precisa de mais memória, e não de mais núcleos${roomier(node)}.${fewer}`, needs);
			return say(`Pra evitar, ${piece} precisa de ${more} ou de menos espera lá dentro: ${format.list(["mais núcleos atendem mais rápido", ...ways])}.`, needs);
		}
		case "fault": return say(`Não dá pra zerar: enquanto o defeito durar, o que chega ${inThe(node)} volta com erro. Dá pra diminuir a fatia dessa peça: com mais servidores atrás do balanceador, cada um recebe menos. E o algoritmo importa: em "menos conexões", quem erra rápido parece sempre livre e acaba recebendo mais.`, ["lb"]);
		case "limited": return say("Aqui o corte é o próprio conserto: é o limitador fazendo o trabalho dele. Só seria problema se cortasse gente de verdade.");
		case "breaker-open": {
			const later = tryLater(design, scope);
			if (later) return say(`Enquanto o serviço de fora estiver lento, o que depende dele falha: o disjuntor troca uma espera longa por um erro rápido. ${later}`);
			return say("Não dá pra zerar: enquanto o serviço de fora estiver lento, o que depende dele falha. O disjuntor troca uma espera longa por um erro rápido, e é isso que mantém o resto do site de pé.");
		}
		case "breaker-timeout": {
			const later = tryLater(design, scope);
			if (later) return say(`São os pedidos que o disjuntor deixa passar pra perceber a lentidão e, depois, pra testar se o serviço voltou. ${later}`);
			return say("Não dá pra zerar: são os pedidos que o disjuntor precisa deixar passar pra perceber a lentidão e, depois, pra testar se o serviço voltou.");
		}
		case "no-partner": return node.kind === "breaker" ? say("Pra evitar, puxe um fio do disjuntor até o serviço de fora.", ["partner"]) : say("Pra evitar, ligue o servidor no serviço de fora: direto, ou passando por um disjuntor.", ["partner"]);
		case "down":
			if (c.stranded) return say("Pra evitar, ponha mais servidores atrás de um balanceador: quando um cai, o balanceador percebe e manda os pedidos pros outros.", ["lb"]);
			if (node.kind === "server") return say(`${unavoidable} Dá pra diminuir: com mais servidores atrás de um balanceador, cada um carrega menos pedidos, e os outros seguem atendendo.`, ["lb"]);
			if (node.kind === "db" && sharesReads(design, node)) return say(`${unavoidable} A réplica ligada no banco e nos servidores já diminui a perda: as leituras se dividem entre os dois, então menos pedidos estavam no principal na hora da queda.`);
			if (node.kind === "db") return say(`${unavoidable} Dá pra diminuir: com uma réplica ligada no banco e nos servidores, as leituras se dividem entre os dois, e menos pedidos estão no principal na hora em que ele cai.`, ["replica"]);
			return say(`${unavoidable} O que diminui a perda é ter outra peça igual dividindo o trabalho com ela.`);
		case "db-down": {
			const data = dataOf(design, node);
			const stranger = data.standby && !data.heir ? data.standby : null;
			if (node.kind === "worker") {
				if (!data.primary && data.copy) return say(`Pra evitar, ligue ${the(node)} também no banco principal: é nele que o worker grava enquanto ele está no ar.`, ["db"]);
				if (data.heir) return say("Não dá pra zerar com estas peças: a troca leva esse tempo. Ligado na réplica, o worker volta a gravar assim que ela assume.");
				if (stranger) return say(`Pra evitar, ligue ${the(node)} também ${inThe(stranger)}: quando o banco principal cai, é ela que assume, e o worker passa a gravar nela.`);
				return say(`Pra evitar, o banco precisa de quem assuma: uma réplica ligada nele (pra copiar os dados) e ${inThe(node)} (pra ele ter onde gravar depois da queda).`, ["replica"]);
			}
			if (!data.primary) return say(`Pra evitar, ligue ${the(node)} também no banco principal: é por ele que as gravações entram.`, ["db"]);
			if (data.heir) return say("Não dá pra zerar com estas peças: a troca leva esse tempo. A réplica ligada no banco e no servidor é o que deixa a perda pequena assim.");
			if (stranger) return say(`Pra evitar, ligue ${the(node)} também ${inThe(stranger)}: é ela que assume o lugar do banco principal quando ele cai.`);
			return say(`Pra evitar, o banco precisa de quem assuma: uma réplica ligada nele (pra copiar os dados) e ${inThe(node)} (pra ele ter a quem recorrer). Ela responde as leituras e, ${secs(TIMING.failover)} depois da queda, assume as gravações.`, ["replica"]);
		}
		case "lb-empty": return say("Pra evitar, puxe um fio do balanceador até cada servidor que vai atender.");
		case "lb-no-healthy": return say("Pra evitar, o balanceador precisa de mais de um servidor: enquanto um estiver no ar, os pedidos continuam sendo atendidos.");
		case "cdn-no-origin": return say("Pra evitar, puxe um fio da CDN até um servidor ou um balanceador.");
		case "replica-empty": return say("Pra evitar, puxe um fio do banco principal até a réplica: é por ele que a cópia chega.", ["db"]);
		case "replica-readonly": return say("Pra evitar, ligue o servidor no banco principal: é por ele que as gravações entram.", ["db"]);
		case "queue-full": return say("Pra evitar, a fila precisa esvaziar no ritmo em que enche: mais workers puxando dela.", ["worker"]);
		case "worker-no-db": return say("Pra evitar, puxe um fio do worker até o banco.", ["db"]);
		case "job-stuck":
			if (node.kind === "server") return say("Pra evitar, uma fila com workers tira as tarefas pesadas de dentro do servidor: ele anota a tarefa e libera a vaga na hora.", ["queue", "worker"]);
			if (node.kind === "queue" && !design.wires.some((w) => w.from === node.id)) return say("Pra evitar, ligue pelo menos um worker na fila.", ["worker"]);
			if (scope.machines) return say("Pra evitar, ponha mais workers puxando da mesma fila, ou dê a eles máquinas com mais núcleos: cada núcleo processa uma tarefa de cada vez.", ["worker"]);
			return say(`Pra evitar, ponha mais workers puxando da mesma fila: cada um a mais processa ${worker.slots} tarefas de cada vez.`, ["worker"]);
		case "no-handler": return say("");
	}
}
var levels = {
	"no-ar": {
		title: "No ar",
		ask: "Colocar o site da PãoJá no ar.",
		story: ["A PãoJá entrega pão quente de manhã cedo. Até ontem os pedidos chegavam por telefone. Agora a dona, Marta, quer um site.", "É pouca gente por enquanto. Cada visita consulta o cardápio, que fica guardado no banco de dados."],
		scenario: "15 segundos de movimento tranquilo: 2 consultas por segundo.",
		phases: ["Movimento tranquilo"],
		hints: [
			"Arraste um Servidor e um Banco da lista de peças pra folha.",
			"Toque na bolinha e depois na outra peça, ou arraste o fio. Pra soltar, selecione o fio e use o ×.",
			"Os usuários falam com o servidor, e o servidor consulta o banco."
		],
		lesson: {
			title: "Três camadas",
			body: "Quase todo sistema web começa assim: alguém pede, um servidor decide o que fazer, um banco guarda os dados. Repare que o servidor fica com a vaga ocupada enquanto espera o banco responder. Isso vai importar daqui pra frente."
		}
	},
	"maquina-maior": {
		title: "Máquina maior",
		ask: "Aguentar o triplo de gente.",
		story: [
			"Deu certo: na primeira semana, o site da PãoJá encheu de pedidos. Agora, na hora do pão, chega o triplo de gente.",
			`Um servidor atende ${server.slots} pedidos por vez. Com as ${server.slots} vagas ocupadas, os próximos esperam numa fila curta. Quando a fila enche, ele recusa.`,
			"Tem dois jeitos de crescer: trocar o servidor por uma máquina maior, ou pôr mais servidores com um balanceador na frente. Os dois funcionam; o que muda é o preço. Cada peça tem um custo por mês, escrito nela, e a soma de tudo que está na folha precisa caber no orçamento."
		],
		scenario: "O movimento sobe de 2 pra 6 consultas por segundo.",
		phases: ["Começo da manhã", "Hora do pão"],
		hints: [
			`Olhe o Servidor A no pico: as ${server.slots} vagas lotam e ele começa a recusar.`,
			"Selecione o servidor na folha e procure “Tamanho da máquina” nos detalhes da peça. O tamanho G daria conta, mas não cabe no orçamento.",
			"Mais máquinas: os usuários só conhecem um endereço, então ponha um Balanceador na frente e ligue nele os servidores, e cada servidor no banco. Depois compare o custo das duas saídas."
		],
		lesson: {
			title: "Vertical ou horizontal",
			body: `Os dois jeitos passam. Trocar por uma máquina maior é a escala vertical: nada muda no desenho, e aqui o projeto fica em ${money(costAt("server", 2) + db.cost)}. Pôr mais servidores atrás de um balanceador é a escala horizontal: ${money(lb.cost + 2 * server.cost + db.cost)}. Nesse tamanho a vertical sai mais barata, porque dispensa o balanceador. Mas ela tem teto: a G é a maior máquina que existe, e custa mais que quatro pequenas. A horizontal não tem teto, e se um servidor cair os outros seguem. A próxima prancha mostra quando cada uma vale a pena.`
		}
	},
	"saiu-no-jornal": {
		title: "Saiu no jornal",
		ask: "Aguentar o movimento depois da reportagem.",
		story: ["O jornal da cidade fez uma matéria sobre a PãoJá. Amanhã cedo vai ter muito mais gente no site ao mesmo tempo: o dobro do pico da semana passada.", "Da última vez, dava pra escolher entre uma máquina maior e mais servidores. Desta vez, faça as contas antes: o orçamento continua curto."],
		scenario: "O movimento sobe de 3 pra 12 consultas por segundo e fica lá.",
		phases: ["Antes da reportagem", "Todo mundo leu o jornal"],
		hints: [
			"Experimente o Servidor A no tamanho G e rode: repare em quem lota primeiro, e no custo.",
			"Os usuários só conhecem um endereço. Um Balanceador recebe os pedidos e reveza entre os servidores ligados nele, e cada servidor novo também precisa do banco.",
			"Com os servidores divididos, o gargalo passa pro banco. Ele guarda os dados, então não dá pra ter vários iguais: o jeito é uma máquina maior."
		],
		lesson: {
			title: "Escala horizontal",
			body: `Em vez de uma máquina maior, várias iguais atrás de um balanceador. Quatro servidores P e um balanceador custam ${money(4 * server.cost + lb.cost)} e têm as mesmas ${4 * server.slots} vagas de um servidor G, que custa ${money(costAt("server", 4))}. E não tem teto: precisando de mais, é só pôr mais um. Isso funciona porque servidor não guarda nada. O banco guarda, e por isso ele cresceu do outro jeito: na vertical.`
		}
	},
	"pane-as-seis": {
		title: "Pane às seis",
		ask: "Continuar atendendo quando um servidor cair.",
		story: [
			"Semana passada um servidor travou às 6 da manhã, bem na hora do pão. Marta quer garantia de que isso não derruba o site de novo.",
			"Hoje o site roda em dois servidores: um M, que faz a maior parte do trabalho, e um P. E a conta do mês já está no limite do orçamento.",
			`No ensaio, um servidor cai no meio do movimento e não volta. O balanceador confere a saúde dos servidores, mas leva ${secs(TIMING.detect)} pra perceber a queda.`
		],
		scenario: "6 consultas por segundo. Aos 10 s, o servidor mais ocupado cai.",
		phases: ["Manhã normal", "Um servidor a menos"],
		hints: [
			"Qual servidor é o mais ocupado? É ele que cai. O que sobra dá conta de 6 consultas por segundo?",
			"Um servidor P atende umas 3 consultas por segundo, e o M, o dobro. Pôr mais um P aguenta a queda, mas não cabe no orçamento.",
			"Troque o servidor M por um P e acrescente mais um P. Três iguais custam menos, e perder qualquer um deixa dois de pé."
		],
		lesson: {
			title: "Folga pra falhar",
			body: "Redundância não é ter duas de cada coisa: é sobrar capacidade depois que uma peça cai. Se você precisa de N servidores pra dar conta, rode N+1. Uma máquina maior no lugar de uma a mais não serve: a grande é a que mais trabalha, e quando ela cai leva junto a maior parte da capacidade. E repare no segundo em que o balanceador ainda não sabia da queda: os pedidos mandados pro servidor morto se perderam."
		}
	},
	cardapio: {
		title: "Cardápio na ponta da língua",
		ask: "Aguentar a fila na porta sem estourar a conta.",
		story: ["A PãoJá cresceu, e quase todo mundo olha os mesmos itens: pão francês, pão de queijo, sonho.", "O sistema vai ser montado de novo, do zero, e desta vez você decide tudo: a folha começa só com os usuários, e a lista tem todas as peças que você já conhece e uma nova."],
		scenario: "O movimento sobe até 14 consultas por segundo, quase todas nos mesmos itens.",
		phases: ["Padaria abrindo", "Fila na porta"],
		hints: [
			"Comece pelo que você já sabe montar: balanceador, servidores e banco. Rode o ensaio e veja onde aperta.",
			`O banco P atende ${db.slots} consultas por vez, e todo pedido passa por ele. Mais servidores só mandam mais consultas pro mesmo banco. E um banco maior só daria conta com mais servidores, o que não cabe no orçamento.`,
			"Quase todo mundo pede os mesmos itens. Ligue cada servidor num Cache: ele responde o que se repete, e aí o banco P dá conta do resto."
		],
		lesson: {
			title: "Cache",
			body: `Guardar na memória a resposta do que mais se pede. Funciona porque o acesso é desigual: poucos itens concentram a maioria das consultas. No começo o cache está vazio e tudo passa direto pro banco, e ele vai esquentando conforme os pedidos se repetem. Trocar por um banco M não bastaria: sem o cache, cada consulta segura a vaga do servidor até o banco responder, e ainda faltaria mais um servidor. Os dois juntos somam ${money(costAt("db", 2) - db.cost + server.cost)} por mês a mais, contra ${money(cache.cost)} do cache, que alivia o banco e os servidores de uma vez.`
		}
	},
	"nota-fiscal": {
		title: "Nota fiscal",
		ask: "Emitir nota fiscal sem travar o site.",
		story: [
			`Agora cada compra emite nota fiscal, e isso é lento: ${secs(worker.jobMs)} de processamento por nota. Às 7 da manhã as notas chegam em rajada.`,
			"Na rajada, o cardápio não pode ficar lento pra quem só quer olhar. E o cliente não precisa esperar a nota ficar pronta, só saber que o pedido foi recebido. Mas toda nota tem que ser emitida.",
			"A folha começa só com os usuários: monte o sistema inteiro com as peças da lista."
		],
		scenario: "4 consultas por segundo o tempo todo. Dos 6 aos 14 s, mais 2,5 notas fiscais por segundo.",
		phases: [
			"Só consultas",
			"Rajada de notas fiscais",
			"Depois da rajada"
		],
		hints: [
			"Monte o que você já sabe e olhe os servidores durante a rajada: cada nota prende uma vaga por mais de 3 segundos.",
			"Mais servidores até atendem todo mundo, mas o cardápio fica lento. Com uma Fila ligada, o servidor só anota a tarefa e libera o cliente na hora.",
			"A fila precisa de Workers pra puxar as tarefas, e cada worker precisa do banco pra gravar o resultado. Um worker só não termina as notas a tempo, e três não cabem no orçamento."
		],
		lesson: {
			title: "Fila e trabalho assíncrono",
			body: "Trabalho lento não precisa acontecer enquanto o cliente espera. O servidor deixa um recado na fila e responde na hora. Os workers processam no ritmo deles. A fila absorve a rajada: enche rápido, esvazia devagar, e ninguém é recusado. Mais servidores até atenderiam todo mundo, mas o cardápio ficaria lento na rajada e eles ficariam parados o resto do dia."
		}
	},
	"foto-de-pao": {
		title: "Foto de pão em 4K",
		ask: "Pôr no ar o cardápio com fotos sem estourar a conta.",
		story: ["O cardápio novo tem foto grande de cada pão. Cada visita carrega várias imagens, e são sempre as mesmas dez fotos.", "A folha começa só com os usuários, e o orçamento é curto: monte o sistema inteiro com as peças da lista."],
		scenario: "4 consultas por segundo, e as fotos sobem de 4 pra 12 por segundo.",
		phases: ["Cardápio novo no ar", "Todo mundo vendo as fotos"],
		hints: [
			"Monte o que você já sabe e veja o que ocupa os servidores: a maior parte é pedido de foto, que nem passa pelo banco.",
			"O Cache guarda respostas do banco. Foto é arquivo: quem guarda cópia de arquivo é a CDN, e ela responde sem incomodar os servidores.",
			"Os usuários só conhecem um endereço: ligue-os na CDN, e a CDN no balanceador (ou direto num servidor)."
		],
		lesson: {
			title: "CDN",
			body: "Arquivo que não muda pode ser entregue por uma rede de cópias perto do usuário. Na primeira vez que alguém pede uma foto, a CDN busca na origem e guarda. Da segunda em diante ela responde sozinha. O que é dinâmico continua passando por ela até os servidores. Cache e CDN guardam cópia, mas de coisas diferentes: o cache, do que o servidor pergunta pro banco; a CDN, do arquivo inteiro, antes de ele chegar no servidor."
		}
	},
	"banco-tropecou": {
		title: "O banco tropeçou",
		ask: "Aguentar o pico da manhã mesmo com o banco principal caindo no meio.",
		story: [
			"Semana passada o banco caiu na hora de maior movimento, e o site ficou fora do ar até alguém reiniciar a máquina. A Marta não quer passar por isso de novo.",
			`Uma réplica mantém uma cópia dos dados do banco principal. Ela atende leituras desde o começo e, ${secs(TIMING.failover)} depois de o principal cair, assume também as compras. Isso quando está ligada direito.`,
			"A folha começa só com os usuários: monte o sistema inteiro. Ele precisa aguentar o pico e continuar atendendo depois da queda, dentro do orçamento."
		],
		scenario: "As consultas sobem de 5 pra 12 por segundo, e as compras de 1,5 pra 2,5. Aos 14 s, no meio do pico, o banco principal cai e não volta.",
		phases: [
			"Manhã normal",
			"Pico da manhã",
			"Sem o banco principal"
		],
		hints: [
			"Comece pelo pico: 12 consultas por segundo não cabem num servidor só, nem em dois pequenos, e a máquina grande estoura o orçamento. E sem cache toda consulta vai até o banco.",
			"Uma Réplica só tem os dados se o banco principal estiver ligado nela. Sem esse fio, ela recebe consultas e não tem o que responder.",
			"Depois da queda, cada servidor precisa de um caminho até a réplica: ligue todos nos dois bancos. O que só conhece o principal fica sem banco."
		],
		lesson: {
			title: "Réplica e failover",
			body: "Uma réplica recebe cópia de tudo que o principal grava. Com os dois no ar, ela divide as leituras. Quando o principal cai, ela é promovida e passa a aceitar gravações. Essa troca se chama failover, e não é instantânea: por alguns segundos as compras falham. Projetar pra falha é escolher quanto dessa janela você aceita. E uma réplica que não recebe a cópia do principal é pior que nenhuma: dá a impressão de segurança e ainda responde erro nas leituras que recebe."
		}
	},
	"dia-das-maes": {
		title: "Dia das Mães",
		ask: "O maior movimento do ano, com tudo junto.",
		story: ["Domingo de Dia das Mães: cardápio, fotos, compras e notas fiscais, tudo ao mesmo tempo. E alguma coisa sempre quebra no pior momento.", "Você começa só com o básico e o orçamento é justo. Use o que aprendeu nas outras pranchas."],
		scenario: "O movimento cresce até 12 consultas, 10 fotos e 1,5 compra por segundo. Dos 8 aos 18 s, mais 2 notas por segundo. Aos 18 s, um servidor cai.",
		phases: [
			"Domingo cedo",
			"Café da manhã das mães",
			"Um servidor a menos"
		],
		hints: [
			"Rode uma vez e veja o que quebra primeiro. Resolva um gargalo por vez.",
			"Fotos pedem CDN, consultas repetidas pedem cache, notas pedem fila e workers.",
			"Um servidor vai cair: sobre capacidade depois da queda, e deixe o balanceador desviar dele."
		],
		lesson: {
			title: "Projeto completo",
			body: "Nenhuma peça resolve tudo. Cada uma tira um tipo de carga de cima de outra: a CDN poupa os servidores, o cache poupa o banco, a fila poupa quem está esperando. O trabalho de projetar é achar o gargalo da vez e saber qual peça alivia ele."
		}
	},
	"robo-na-porta": {
		title: "Robô na porta",
		ask: "Continuar atendendo os clientes enquanto um robô varre o cardápio.",
		story: [
			"Um concorrente pôs um robô pra copiar os preços da PãoJá. Ele pede o cardápio inteiro, item por item, sem parar, tudo do mesmo endereço. E vai começar bem na hora do almoço.",
			"O cache não ajuda contra ele: o robô pede justamente o que ninguém pede. Cada pedido dele ocupa um servidor e vai até o banco, e os clientes de verdade ficam sem vaga.",
			"A folha começa só com os usuários: monte o sistema pro movimento do almoço. Crescer pra aguentar também o robô não cabe no orçamento. E ele nem é cliente: os pedidos dele não entram na conta do que o projeto precisa atender."
		],
		scenario: `As consultas dos clientes sobem de 5 pra 10 por segundo, com 1 compra por segundo. Aos 8 s o robô chega: mais 14 pedidos por segundo, de um endereço só.`,
		phases: [
			"Manhã normal",
			"Hora do almoço",
			"O robô chegou"
		],
		hints: [
			"Monte primeiro o que atende os clientes no pico: balanceador, servidores, cache e banco. Rode e olhe os servidores quando o robô chega: os pedidos dele são os que têm uma anteninha.",
			`Um Limitador de taxa conta os pedidos de cada endereço e deixa passar só ${limiter.cap} por segundo. Cliente de verdade nunca chega nisso; o robô passa muito.`,
			"Ele tem que ficar na entrada, antes do balanceador: ligue os usuários nele, e ele no balanceador. O que é cortado ali nem chega aos servidores."
		],
		lesson: {
			title: "Nem todo pedido merece resposta",
			body: "Capacidade é pra cliente. Quando um endereço só manda mais que todos os outros juntos, a resposta barata não é crescer: é recusar na porta. O limitador de taxa conta por origem, e por isso não atrapalha quem usa o site de verdade. Ele também protege de um erro seu: um aplicativo com defeito que fica pedindo sem parar parece um robô, e recebe o mesmo tratamento."
		}
	},
	"parceiro-travou": {
		title: "O parceiro travou",
		ask: "Manter o cardápio no ar quando o pagamento parar de responder.",
		story: [
			"A PãoJá passou a cobrar pelo cartão dentro do site. Quem cobra é um parceiro de pagamento: o servidor chama o parceiro e, quando ele confirma, grava a compra.",
			`Hoje, no meio do movimento, o parceiro vai ficar lento por alguns segundos: em vez de responder na hora, leva ${secs(RESILIENCE.stall)}. O servidor fica com a vaga presa esperando, e as vagas acabam.`,
			"A folha começa com os usuários e o parceiro, que é de fora: monte o resto. Enquanto o parceiro estiver lento, as compras vão falhar, e isso não tem jeito. O que não pode é o cardápio sair do ar junto."
		],
		scenario: "As consultas sobem de 4 pra 9 por segundo, com 2 compras por segundo. Dos 10 aos 16 s, o parceiro de pagamento fica lento.",
		phases: [
			"Tudo normal",
			"Movimento subindo",
			"Parceiro lento",
			"Parceiro de volta"
		],
		hints: [
			"Monte o sistema pro pico e ligue os servidores no parceiro. Rode e olhe as vagas quando ele fica lento: elas enchem de compras esperando, e as consultas ficam de fora.",
			`Um Disjuntor entra entre o servidor e o parceiro. Ele espera só ${seconds(RESILIENCE.wait)} e, com ${breaker.cap} falhas seguidas, abre: passa a recusar na hora, sem nem chamar.`,
			"Ligue cada servidor no disjuntor, e o disjuntor no parceiro, em vez de ligar os servidores direto nele. A compra falha rápido e a vaga volta pra quem quer ver o cardápio."
		],
		lesson: {
			title: "Errar rápido",
			body: "Uma peça lenta derruba mais que uma peça caída: quem cai responde erro na hora, quem trava segura todo mundo esperando. É assim que a falha de um serviço de fora vira a queda do site inteiro. O disjuntor troca espera por erro: desiste cedo, abre (para de chamar por um tempo) e, meio aberto, deixa um pedido passar pra ver se o serviço voltou. Você perde as compras daqueles segundos, a maior parte delas já perdida de qualquer jeito, e salva todo o resto."
		}
	},
	"encurtador-1": {
		title: "O básico",
		ask: "Projete um encurtador de links.",
		story: ["A pergunta: projete um serviço que transforma um endereço comprido num curto. Quem abre o curto é mandado pro endereço original.", "São uns 80 milhões de links novos por mês, e cada link é aberto, em média, 10 vezes. A resposta tem que ser rápida e o serviço não pode recusar acesso."],
		scenario: `O movimento sobe até 300 acessos e 30 links novos por segundo. No ensaio, cada pedido vale 50 de verdade: 300 acessos viram 6.`,
		phases: ["Madrugada", "Horário comercial"],
		hints: [
			"Comece pelo caminho de um acesso: usuário, servidor, banco.",
			"Um servidor P só não aguenta, e os usuários só conhecem um endereço: balanceador na frente de vários servidores.",
			"Os servidores não guardam nada, então tanto faz qual atende. O link fica no banco."
		],
		lesson: {
			title: "Servidores sem estado",
			body: "A resposta clássica começa assim: balanceador, alguns servidores iguais e um banco. Como o servidor não guarda nada, qualquer um atende qualquer acesso, e crescer é só pôr mais um. Repare na proporção das contas: são 10 leituras pra cada gravação. As próximas perguntas vão explorar isso.",
			vertical: "Você passou com um servidor só, maior. Aqui ele aguenta, mas tem teto: com o dobro do movimento só o G dá conta, e com o triplo nem ele. E se o servidor cair, cai o serviço inteiro. Na entrevista, diga isso antes que perguntem."
		}
	},
	"encurtador-2": {
		title: "Um link viralizou",
		ask: "E se um link viralizar?",
		story: ["Pergunta de seguimento: alguém famoso postou um dos links, e em poucos segundos todo mundo está abrindo o mesmo endereço.", "O desenho é o mesmo da etapa anterior. Ele aguenta?"],
		scenario: `O movimento normal continua, e um link só chega a mais 350 acessos por segundo (7 no ensaio).`,
		phases: ["Dia normal", "O link viralizou"],
		hints: [
			"Repare em quem lota primeiro: os servidores ou o banco?",
			"Todo mundo pede o mesmo link. Faz sentido perguntar pro banco toda vez?",
			"Um Cache ligado nos servidores guarda os links mais abertos. Um banco maior não resolveria sozinho: sem o cache, os servidores é que passariam a lotar."
		],
		lesson: {
			title: "Cache e chave quente",
			body: "Quando todo mundo pede a mesma coisa, guardar a resposta na memória tira a maior parte da carga do banco. Num encurtador isso funciona muito bem, porque o endereço de um link quase nunca muda: o cache não fica desatualizado. Na entrevista, esse é o problema da chave quente (hot key), e o cache é a resposta esperada."
		}
	},
	"encurtador-3": {
		title: "O banco caiu",
		ask: "E se o banco cair?",
		story: ["Última pergunta: o banco de dados cai no meio do dia e não volta tão cedo.", "Quem abre um link não pode ficar sem resposta. Quem cria link novo pode esperar alguns segundos, mas não muitos."],
		scenario: "300 acessos e 30 links novos por segundo. Aos 10 s, o banco cai e não volta.",
		phases: ["Tudo no ar", "Sem o banco principal"],
		hints: [
			"Sem banco, só o que está no cache continua respondendo.",
			"Uma Réplica mantém cópia dos dados. Ela precisa estar ligada no banco e em cada servidor.",
			"Por alguns segundos, até a réplica assumir, os links novos falham. Os acessos seguem, pela réplica e pelo cache."
		],
		lesson: {
			title: "Réplica e failover",
			body: "Com uma réplica, os acessos nem percebem a queda: ela já tinha os dados e passa a atender sozinha. Só os links novos falham por alguns segundos, até ela ser promovida. Num sistema de muita leitura, essa é uma troca boa: leitura sempre no ar, gravação com uma janela curta de falha. Na entrevista, vale dizer em voz alta qual dos dois lados você protegeu e por quê."
		}
	},
	"notificacoes-1": {
		title: "O básico",
		ask: "Projete um sistema de notificações.",
		story: ["A pergunta: projete o sistema que manda avisos pro celular das pessoas (o pedido saiu pra entrega, alguém comentou a sua foto). Outros sistemas pedem o envio, e o aplicativo consulta a caixa de avisos de cada pessoa.", "São uns 5 milhões de avisos por dia. Mandar um aviso é lento: falar com o serviço de avisos do celular leva alguns segundos. Quem pediu o envio não pode ficar esperando, e abrir a caixa de avisos tem que ser rápido."],
		scenario: `O movimento sobe até 200 consultas e 60 avisos por segundo. No ensaio, cada pedido vale 50 de verdade: 200 consultas viram 4.`,
		phases: ["Madrugada", "Dia cheio"],
		hints: [
			"Comece pelo caminho de uma consulta: usuário, servidor, banco. Depois veja o que acontece com o servidor quando chega um aviso pra mandar.",
			`Mandar um aviso prende uma vaga do servidor por ${secs(worker.jobMs)}. Enquanto isso, quem só quer consultar espera.`,
			"Com uma Fila, o servidor só anota o aviso e responde na hora. Os Workers mandam no ritmo deles: dois dão conta do movimento normal."
		],
		lesson: {
			title: "Trabalho lento vai pra fila",
			body: "A resposta clássica pra notificações é assíncrona: o servidor aceita o pedido, deixa um bilhete na fila e responde na hora, e os workers fazem o envio no ritmo deles. Assim o trabalho lento não ocupa as vagas de quem atende, e abrir a caixa de avisos continua rápido. Na entrevista, vale dizer o preço disso: o aviso sai alguns segundos depois, e quem pediu o envio só sabe que ele foi aceito, não que chegou."
		}
	},
	"notificacoes-2": {
		title: "A campanha",
		ask: "E se o marketing mandar um aviso pra todo mundo?",
		story: ["Pergunta de seguimento: o marketing dispara uma campanha, e em poucos segundos entram mais avisos do que no minuto inteiro.", "Os avisos da campanha não precisam sair na hora, mas têm que sair quase todos antes do ensaio acabar. E abrir a caixa de avisos não pode ficar lento enquanto isso."],
		scenario: `Aos 6 s a campanha entra: 250 avisos por segundo durante 5 segundos (5 por segundo no ensaio), por cima do movimento normal.`,
		phases: [
			"Dia normal",
			"A campanha",
			"Esvaziando a fila"
		],
		hints: [
			"Olhe a fila durante a campanha: ela enche rápido e esvazia devagar. É ela fazendo o trabalho dela.",
			"O que decide é se a fila esvazia a tempo. A campanha são uns 20 avisos a mais que o normal, e quem esvazia é o worker que sobra depois dela.",
			"Com dois workers quase não sobra nada depois da campanha; com três, sobra o bastante. E os servidores também recebem o pico: anotar na fila é rápido, mas são muitos pedidos juntos."
		],
		lesson: {
			title: "A fila absorve o pico",
			body: "Sem fila, o sistema teria que ser do tamanho do pico o dia inteiro. Com ela, o pico vira espera: a fila enche em segundos e os workers esvaziam no ritmo deles. O que você dimensiona deixa de ser \"quantos avisos por segundo no pior momento\" e passa a ser \"em quanto tempo a fila tem que esvaziar\". Na entrevista, esse é o momento de falar de prazo: um aviso de campanha pode atrasar um minuto, um código de login não."
		}
	},
	"notificacoes-3": {
		title: "Um worker caiu",
		ask: "E se um worker cair no meio da campanha?",
		story: ["Última pergunta: no meio da campanha, um dos workers cai e não volta.", "Nenhum aviso pode se perder por causa disso, e a campanha ainda tem que terminar de sair."],
		scenario: "A mesma campanha da etapa anterior. Aos 9 s, o worker mais ocupado cai e não volta.",
		phases: [
			"Dia normal",
			"A campanha",
			"Um worker a menos"
		],
		hints: [
			"Veja o que acontece com os avisos que estavam no worker que caiu: eles voltam pra fila.",
			"Nada se perde, mas agora há um worker a menos pra esvaziar a fila a tempo.",
			"Folga é ter worker sobrando depois da queda: se três davam conta da campanha, são quatro."
		],
		lesson: {
			title: "A fila não esquece",
			body: "O aviso só sai da fila quando o worker termina. Se o worker cai no meio, a tarefa volta e outro pega: por isso uma queda de worker custa tempo, e não avisos. O que sobra pra resolver é capacidade, a conta de sempre: o sistema tem que dar conta com uma máquina a menos. Na entrevista, vale citar o efeito colateral: uma tarefa que volta pode ser feita duas vezes, então o envio tem que aguentar repetição sem mandar o mesmo aviso em dobro."
		}
	},
	"video-1": {
		title: "O básico",
		ask: "Projete um site de vídeos.",
		story: ["A pergunta: projete um site em que as pessoas enviam vídeos e assistem aos dos outros.", "São uns 40 milhões de visualizações e 1,3 milhão de envios por dia. Cada vídeo enviado precisa ser convertido antes de ir pro ar, e isso é demorado. Os envios chegam em ondas: quando acaba um jogo, todo mundo manda o seu ao mesmo tempo."],
		scenario: `O movimento sobe até 450 vídeos assistidos e 150 páginas por segundo. Aos 12 s vem uma onda de envios: 200 por segundo durante 4 segundos. No ensaio, cada pedido vale 50 de verdade: 450 vídeos viram 9.`,
		phases: [
			"Madrugada",
			"Dia cheio",
			"Onda de envios",
			"Depois da onda"
		],
		hints: [
			"São dois caminhos bem diferentes. Assistir é entregar um arquivo que não muda. Enviar é trabalho pesado, que ninguém precisa esperar terminar.",
			"O vídeo é arquivo estático: a CDN entrega sem ocupar servidor. Ligue os usuários nela, e ela no balanceador.",
			"A conversão vai pra uma Fila, e os Workers puxam dali. A onda são uns 15 envios a mais: a fila segura, e dois workers esvaziam a tempo."
		],
		lesson: {
			title: "Dois caminhos",
			body: "Um site de vídeos é dois sistemas num só. O de assistir é leitura de arquivo que não muda: vai pra CDN, que entrega de perto do usuário e tira dos servidores a maior parte das visualizações. O de enviar é trabalho pesado e em ondas: vai pra fila, e os workers convertem no ritmo deles. Na entrevista, separar os dois logo no começo mostra que você leu as contas: são 30 visualizações pra cada envio, e cada envio dá muito mais trabalho."
		}
	},
	"video-2": {
		title: "Um vídeo viralizou",
		ask: "E se um vídeo viralizar?",
		story: ["Pergunta de seguimento: um vídeo estoura, e em poucos segundos todo mundo está assistindo ao mesmo vídeo e abrindo a mesma página.", "O desenho é o mesmo da etapa anterior. Ele aguenta?"],
		scenario: `O movimento normal continua, e um vídeo só chega a mais 400 visualizações e 250 páginas por segundo (8 e 5 no ensaio).`,
		phases: ["Dia normal", "O vídeo viralizou"],
		hints: [
			"O arquivo do vídeo a CDN já entrega: depois da primeira vez, ela nem pergunta pros servidores.",
			"A página do vídeo é outra história: título, autor e contagem saem do banco, e todo mundo pede a mesma.",
			"Um Cache ligado nos servidores guarda a página mais pedida. Mais um servidor também aguentaria, mas não cabe no orçamento."
		],
		lesson: {
			title: "Cada camada com a sua memória",
			body: "O vídeo viral são dois picos. O do arquivo, a CDN absorve sozinha: é o mesmo arquivo pra todo mundo. O da página cai nos servidores e no banco, e aí quem resolve é o cache, que guarda a resposta pronta. É a mesma ideia em dois lugares: guardar perto de quem pede o que muita gente pede igual. Na entrevista, vale dizer o que cada um guarda e por quanto tempo: o arquivo não muda nunca, a contagem de visualizações muda toda hora."
		}
	},
	"video-3": {
		title: "Um servidor caiu",
		ask: "E se um servidor cair com o vídeo no ar?",
		story: ["Última pergunta: com o vídeo viral ainda no ar, o servidor mais ocupado cai e não volta.", "O site pode perder os pedidos que estavam naquele servidor, mas tem que continuar atendendo."],
		scenario: "O vídeo viral continua no ar. Aos 10 s, o servidor mais ocupado cai e não volta.",
		phases: ["Vídeo viral no ar", "Um servidor a menos"],
		hints: [
			"A CDN e o cache continuam de pé, mas o que eles não têm guardado ainda passa pelos servidores.",
			"Com dois servidores, perder um é perder metade. O que sobrou tem que dar conta sozinho.",
			"Folga é ter servidor sobrando depois da queda: mais um ou dois, atrás do mesmo balanceador."
		],
		lesson: {
			title: "Folga pra perder um",
			body: "CDN e cache diminuem a carga, mas não substituem os servidores: o que não está guardado ainda precisa de alguém que atenda. Redundância é a conta de sempre, feita com uma máquina a menos. Com dois servidores, uma queda leva metade da capacidade; com quatro, um quarto. Na entrevista, esse é o fecho natural: depois de mostrar que o sistema é rápido, mostre que ele continua de pé quando uma peça falha."
		}
	},
	"loja-1": {
		title: "O básico",
		ask: "Projete uma loja online.",
		story: ["A pergunta: projete uma loja online. As pessoas abrem a página de um produto, fazem buscas, veem as fotos e compram.", "São uns 20 milhões de consultas por dia. Quem cobra o cartão é um parceiro de pagamento, de outra empresa: o servidor chama o parceiro e, quando ele confirma, grava a compra. Ele já está na folha."],
		scenario: `O movimento sobe até 300 consultas, 300 fotos e 40 compras por segundo. No ensaio, cada pedido vale 50 de verdade: 300 fotos viram 6.`,
		phases: ["Manhã", "Loja cheia"],
		hints: [
			"São três caminhos. A consulta lê do banco. A foto é um arquivo que não muda. A compra só fecha depois que o parceiro de pagamento confirma.",
			"A foto é arquivo estático: a CDN entrega sem ocupar servidor. Ligue os usuários nela, e ela no balanceador.",
			"Pra vender, todo servidor precisa de dois fios: um pro banco e um pro parceiro. Sem o segundo, nenhuma compra passa."
		],
		lesson: {
			title: "Três pedidos, três caminhos",
			body: "Uma loja parece um sistema só, mas cada tipo de pedido pesa num lugar. A foto é arquivo que não muda: a CDN guarda e, da segunda vez em diante, entrega sem ocupar servidor. A consulta lê do banco. A compra é a única que depende de alguém de fora: o parceiro de pagamento, que você não controla. Na entrevista, separar os caminhos logo no começo já mostra onde cada problema vai aparecer quando o movimento subir."
		}
	},
	"loja-2": {
		title: "A promoção",
		ask: "E no dia da promoção?",
		story: ["Pergunta de seguimento: a loja anuncia uma promoção, e o movimento dobra em poucos segundos. Quase todo mundo abre as páginas dos mesmos produtos.", "O mesmo sistema emite a nota fiscal de todas as vendas, as do site e as das lojas, e emitir uma nota demora. No meio da promoção entra de uma vez um lote de notas que estava parado. O desenho é o da etapa anterior. Ele aguenta?"],
		scenario: `O movimento sobe até 575 consultas, 500 fotos, 50 compras e 40 notas fiscais por segundo. Aos 11 s entra o lote: 175 notas por segundo durante 4 segundos (3,5 no ensaio).`,
		phases: [
			"Antes da promoção",
			"A promoção abriu",
			"Lote de notas",
			"Promoção no ar"
		],
		hints: [
			"Com o dobro do movimento, três servidores não bastam: a promoção pede cinco. E a página de produto se repete: um Cache guarda a resposta pronta e tira esse peso dos servidores e do banco.",
			"A nota fiscal é trabalho demorado, e o lote chega todo junto. Uma Fila guarda as notas e os Workers emitem no ritmo deles, sem prender vaga de servidor.",
			"Ligue todos os servidores no cache e na fila. O servidor que fica fora da fila continua emitindo a nota ele mesmo, e o usuário dele espera a nota ficar pronta."
		],
		lesson: {
			title: "O que se repete e o que demora",
			body: "Crescer não é só pôr mais servidor. O que se repete vai pro cache: a resposta fica pronta e nem chega ao banco. O que demora e ninguém precisa esperar vai pra fila: o servidor anota, responde, e os workers fazem no ritmo deles. São dois problemas diferentes, e a peça de um não resolve o outro: cache não emite nota, fila não acelera consulta. Na entrevista, mostre qual pedido aperta qual peça: é isso que justifica cada caixa do desenho."
		}
	},
	"loja-3": {
		title: "Tudo junto",
		ask: "E se tudo der errado no mesmo dia?",
		story: ["Última pergunta: é o maior dia do ano. O movimento passa o da promoção, e todo mundo sai procurando oferta: as buscas crescem, e cada uma é diferente da outra. No mesmo dia, duas coisas dão errado. Um concorrente põe um robô pra copiar os preços: ele faz buscas sem parar, tudo do mesmo endereço. E o parceiro de pagamento fica lento por alguns segundos.", "O robô não é cliente: os pedidos dele não entram na conta. Enquanto o parceiro estiver lento, as compras vão falhar, e isso não tem jeito. O que não pode é a loja inteira sair do ar junto."],
		scenario: `O movimento sobe até 750 consultas (250 delas, buscas), 500 fotos, 60 compras e 60 notas fiscais por segundo, com um lote de 200 notas por segundo aos 11 s. Aos 8 s o robô chega: mais 600 buscas por segundo, de um endereço só (12 no ensaio). Dos 13 aos 18 s, o parceiro de pagamento fica lento.`,
		phases: [
			"A promoção abre",
			"O robô chegou",
			"Parceiro lento",
			"Parceiro de volta"
		],
		hints: [
			"Rode o desenho da etapa anterior e leia o laudo: são três problemas juntos. Comece pelo movimento maior: ele pede mais um servidor e mais um worker. E a busca não se repete, então o cache não ajuda: uma Réplica divide as leituras com o banco. Ligue o banco nela, e cada servidor nos dois.",
			`Os pedidos do robô são os que têm uma anteninha. Um Limitador de taxa deixa passar só ${limiter.cap} por segundo de cada endereço. Ele fica entre a CDN e o balanceador: ligue a CDN nele, e ele no balanceador.`,
			`Com o parceiro lento, cada compra prende uma vaga esperando. Um Disjuntor espera só ${seconds(RESILIENCE.wait)} e desiste: ligue cada servidor nele, e ele no parceiro, no lugar dos fios diretos.`
		],
		lesson: {
			title: "Cada defesa responde a uma falha",
			body: "Um sistema grande não é uma ideia só: é uma pilha de respostas, cada uma pra um problema. A CDN e o cache guardam o que se repete. A réplica divide a leitura. A fila absorve a rajada. O limitador recusa quem abusa. O disjuntor não deixa a lentidão de fora virar a sua. Tire qualquer uma e as outras não cobrem o buraco. Na entrevista, esse é o fecho: dizer pra que serve cada peça do desenho e o que aconteceria sem ela."
		}
	},
	"feed-1": {
		title: "O básico",
		ask: "Projete o feed de uma rede social.",
		story: ["A pergunta: projete o feed de uma rede social. Cada pessoa abre a sua linha do tempo, com as postagens de quem ela segue, e de vez em quando posta alguma coisa.", "São uns 35 milhões de leituras por dia. E a linha do tempo de cada pessoa é diferente da de todas as outras: quase nenhum pedido se repete."],
		scenario: `O movimento sobe até 400 leituras e 100 postagens por segundo. No ensaio, cada pedido vale 50 de verdade: 400 leituras viram 8.`,
		phases: ["Rede calma", "Rede cheia"],
		hints: [
			"Quase tudo aqui é leitura, e um servidor só não dá conta. Comece pelo de sempre: um Balanceador e quatro servidores, todos ligados no banco.",
			"Com quatro servidores, quem passa a recusar é o banco: toda leitura vai parar nele. O Cache não resolve, porque só guarda o que se repete, e aqui cada pessoa lê uma linha do tempo diferente.",
			"Quem divide leitura que não se repete é a Réplica, uma cópia do banco. Ligue o banco nela, e cada servidor nos dois. Com ela, três servidores bastam: o quarto pode sair."
		],
		lesson: {
			title: "Leitura que não se repete",
			body: "Numa rede social quase todo pedido é leitura, e cada pessoa lê a sua linha do tempo. O cache só ajuda quando muita gente pede a mesma coisa: aqui ele quase nunca acerta. O que resolve é ter mais de um banco respondendo: a réplica é uma cópia que divide as leituras com o principal, e as postagens continuam entrando só por ele. Na entrevista, vale perguntar logo no começo se o que as pessoas leem é igual pra todo mundo ou é de cada um. A resposta decide entre cache e réplica."
		}
	},
	"feed-2": {
		title: "Alguém famoso posta",
		ask: "E quando alguém famoso posta?",
		story: ["Pergunta de seguimento: toda postagem precisa ser entregue, isto é, copiada pra linha do tempo de quem segue o autor. É trabalho demorado, e ninguém fica esperando por ele. No dia a dia são poucas entregas.", "Aí uma conta com 800 mil seguidores posta. A entrega dela vem toda de uma vez, e em poucos segundos todo mundo está abrindo a mesma postagem. O desenho é o da etapa anterior. Ele aguenta?"],
		scenario: `O movimento de antes continua (400 leituras e 100 postagens por segundo), com mais 25 entregas por segundo. Aos 8 s a postagem famosa sai, e as leituras dela sobem até 250 por segundo (5 no ensaio). Aos 10 s chega a entrega dela: 200 por segundo durante 4 segundos (4 no ensaio).`,
		phases: [
			"Rede enchendo",
			"Famoso posta",
			"Depois da entrega"
		],
		hints: [
			"São dois problemas novos. A entrega é trabalho demorado, que chega todo de uma vez. E a postagem famosa é uma leitura só, pedida por muita gente.",
			"Entrega é trabalho pra Fila e Workers: o servidor anota a entrega e responde na hora, e os workers fazem no ritmo deles. Ligue todos os servidores na fila, a fila em dois workers, e cada worker no banco.",
			"A postagem famosa se repete, e agora o Cache ajuda: ligue todos os servidores nele. E, com mais gente lendo, os servidores passam de três pra cinco."
		],
		lesson: {
			title: "Gravar uma vez, entregar pra muitos",
			body: "Numa rede social, postar não é uma gravação só: a postagem precisa aparecer na linha do tempo de cada seguidor. Pra quem tem cem seguidores, é pouco. Pra quem tem um milhão, é uma avalanche. Por isso a entrega sai do caminho do pedido: o servidor grava a postagem, põe a entrega na fila e responde. E a postagem que todo mundo abre é o caso do cache: uma resposta igual pra muita gente. Na entrevista, é a pergunta que separa quem conhece o problema: o que acontece quando a conta mais seguida posta?"
		}
	},
	"feed-3": {
		title: "O banco cai no meio da entrega",
		ask: "E se o banco cair no meio da entrega?",
		story: ["Última pergunta: a rede cresceu, e a conta famosa posta de novo. No meio da entrega, o banco principal cai e não volta.", "Uma réplica assume o lugar dele em poucos segundos. Nesse intervalo algumas postagens se perdem, e isso não tem jeito. O que não pode é a rede parar de mostrar a linha do tempo, nem a entrega ficar pela metade."],
		scenario: "O movimento sobe até 550 leituras, 100 postagens e 50 entregas por segundo. A postagem famosa sai aos 8 s e a entrega dela chega aos 10 s, como antes. Aos 12 s, o banco principal cai e não volta.",
		phases: [
			"Rede enchendo",
			"Famoso posta",
			"Sem o banco principal"
		],
		hints: [
			"Rode o desenho da etapa anterior e leia o laudo. Quando o banco cai, a réplica assume as gravações, mas fica sozinha com todas as leituras. Uma segunda Réplica divide esse peso: ligue o banco nela, e cada servidor nela também.",
			"Quem grava precisa saber pra onde ir quando o principal cai. Os servidores já conhecem as réplicas. Os workers também gravam: ligue cada worker nas duas réplicas, senão a entrega para no meio.",
			"A rede cresceu: o movimento agora pede seis servidores, e as entregas, três workers."
		],
		lesson: {
			title: "Quem grava precisa conhecer o reserva",
			body: "A réplica não serve só pra dividir leitura: é ela que assume quando o principal cai. Mas a troca só vale pra quem conhece a réplica. O servidor ligado nos dois bancos continua gravando. O worker que só conhece o principal fica sem ter onde gravar, e a entrega para no meio. E depois da troca sobra um banco a menos: se a conta já estava justa, as leituras não cabem mais. Na entrevista, o fecho é esse: pra cada peça que pode cair, dizer quem assume, quem precisa saber disso e quanta folga sobra depois."
		}
	},
	"api-1": {
		title: "O básico",
		ask: "Projete uma API pública de pagamentos.",
		story: [
			"A pergunta: projete uma API de pagamentos. Lojas de outras empresas chamam a sua API pra cobrar no cartão e, depois, pra consultar se a cobrança foi aprovada. A pessoa clica em pagar na loja, e quem fala com você é o aplicativo da loja.",
			"São uns 9 milhões de cobranças por dia. Quem aprova cada uma é a operadora do cartão, que é de outra empresa: o servidor chama a operadora e, quando ela responde, grava a cobrança. Ela já está na folha, com o nome de Parceiro.",
			"O contrato da API promete resposta rápida. E o aplicativo insiste: quando fica sem resposta, manda o pedido de novo. Clique nos usuários pra ver como ele faz isso."
		],
		scenario: `O movimento sobe até 125 consultas e 100 cobranças por segundo. No ensaio, cada pedido vale 50 de verdade: 100 cobranças viram 2.`,
		phases: ["Madrugada", "Horário comercial"],
		hints: [
			"Comece pelo caminho dos dois pedidos. A consulta: usuários, servidor, banco. A cobrança passa antes pela operadora: ligue o servidor também no Parceiro.",
			`A cobrança é o pedido que mais segura o servidor: ele espera a operadora e depois o banco, e a vaga fica presa por ${seconds(SLOT_MS.charge)}, contando a ida e a volta de cada chamada. Uma consulta ocupa ${seconds(SLOT_MS.read)}. Um servidor só não dá conta, e os usuários só conhecem um endereço: balanceador na frente de vários.`,
			"Com dois servidores nada se perde, porque o aplicativo insiste, mas as consultas passam dos 3 s. São três servidores. E o Cache não ajuda aqui: quase toda consulta é de uma cobrança diferente."
		],
		lesson: {
			title: "O tempo dos outros é seu",
			body: "Numa API que depende de alguém de fora, o tempo desse alguém entra na sua conta: enquanto a operadora não responde, a vaga do servidor fica presa. Por isso uma cobrança pesa mais que o dobro de uma consulta, e é ela que mais ocupa os servidores. E repare no que acontece quando falta um servidor: como quem chama é um programa que tenta de novo, nenhum pedido se perde. O que aparece é demora. Numa API, olhe o tempo de resposta, e não só a taxa de erro."
		}
	},
	"api-2": {
		title: "Um cliente em laço",
		ask: "E se o sistema de uma loja mandar cobrança sem parar?",
		story: [
			"Pergunta de seguimento: a API cresceu. Agora o aplicativo das lojas confere a mesma cobrança várias vezes, até ela ser aprovada: as consultas passaram a se repetir.",
			"E uma das lojas tem um defeito no sistema: ele entrou em laço e manda a mesma cobrança sem parar, tudo do mesmo endereço. Não é um ataque: é um cliente que paga, com um erro no programa. Mas vira um robô. Sozinho, manda cinco vezes as cobranças de todas as outras lojas juntas.",
			`O plano de cada loja dá direito a ${limiter.cap * 50} cobranças por segundo. O que a loja em laço mandar além disso pode voltar com erro, e os pedidos dela não entram na conta. O que não pode é o defeito de um cliente derrubar os outros. O desenho é o da etapa anterior. Ele aguenta?`
		],
		scenario: `As consultas sobem pra 175 por segundo, com as mesmas 100 cobranças. Aos 9 s a loja em laço começa: mais 500 cobranças por segundo, de um endereço só (10 no ensaio).`,
		phases: ["API no ar", "Loja em laço"],
		hints: [
			`Os pedidos da loja em laço são os que têm uma anteninha. Um Limitador de taxa deixa passar só ${limiter.cap} por segundo de cada endereço (${limiter.cap * 50} de verdade): é o limite do plano. Ele fica na entrada: ligue os usuários nele, e ele no balanceador.`,
			"O que o limitador deixa passar ainda é cobrança, e cada uma prende uma vaga esperando a operadora. Com o limitador na folha, os três servidores viram quatro.",
			"As consultas agora se repetem: um Cache guarda a resposta e tira esse peso dos servidores e do banco. Ligue todos os servidores nele. Cobrança o cache não guarda: cada uma precisa ir até a operadora."
		],
		lesson: {
			title: "Limite por cliente",
			body: "Numa API pública, o limitador não é só defesa contra inimigo: é a regra do contrato. Cada cliente tem a sua cota, e o que passa dela volta com erro da porta, sem chegar aos servidores. É isso que impede o defeito de um cliente de virar a queda de todos. Crescer pra aguentar o laço não dá: sem o limitador, nem os seis servidores da prancha seguram. Repare em duas coisas. Cache e limitador resolvem problemas diferentes: muita gente pedindo a mesma coisa é caso de cache, e um só pedindo demais é caso de limitador. E a cota não sai de graça: o que o limitador deixa passar ocupa vaga como qualquer pedido. O sistema se dimensiona pra cota de cada cliente, e não pro abuso."
		}
	},
	"api-3": {
		title: "A operadora engasga",
		ask: "E se a operadora do cartão ficar lenta?",
		story: [
			`Última pergunta: a loja em laço ainda não consertou o sistema, e o movimento cresceu mais um pouco. No meio do ensaio a operadora do cartão fica lenta por alguns segundos: em vez de responder na hora, leva ${secs(RESILIENCE.stall)}.`,
			"Numa loja, a compra feita nessa hora se perde. Aqui quem chama é um programa, e ele pode tentar de novo: o contrato pede que 95% das cobranças passem mesmo assim, e que as consultas continuem rápidas.",
			"Clique nos usuários pra escolher o que o aplicativo das lojas faz quando fica sem resposta: é você quem escreve a biblioteca que ele usa pra chamar a API."
		],
		scenario: "As cobranças sobem pra 115 por segundo, com as mesmas 175 consultas e a loja em laço desde os 5 s. Dos 12 aos 16 s, a operadora do cartão fica lenta.",
		phases: [
			"API no ar",
			"Engasgo",
			"Operadora de volta"
		],
		hints: [
			`Rode o desenho da etapa anterior e leia o laudo. Com a operadora lenta, cada cobrança prende uma vaga esperando. Um Disjuntor espera só ${seconds(RESILIENCE.wait)} e desiste: ligue cada servidor nele, e ele no Parceiro, no lugar dos fios diretos.`,
			`Com o disjuntor, a cobrança falha rápido. Agora falta ela passar: clique nos usuários. Tentando na hora, as ${API_RETRY.tries} tentativas se gastam em uns 6 segundos, e o disjuntor ainda não fechou de novo. Esperando cada vez mais (${seconds(API_RETRY.pause * 1e3)}, depois ${seconds(API_RETRY.pause * 2e3)}), uma delas chega depois.`,
			"Os servidores passam de quatro pra seis, por dois motivos. O movimento cresceu, e com o disjuntor no caminho cada cobrança segura a vaga um pouco mais: o quinto já faz falta com a operadora normal. O sexto é pra onda: quando o disjuntor fecha, as cobranças que esperavam voltam junto com as novas."
		],
		lesson: {
			title: "Errar rápido e tentar depois",
			body: "O disjuntor troca espera por erro: a cobrança falha rápido e a vaga volta pras consultas. Sozinho, ele só salva o resto. Quem salva a cobrança é quem chama: se o aplicativo tenta de novo depois de uma pausa, e cada pausa é o dobro da anterior, uma das tentativas chega com a operadora de volta. Tentar na hora recupera só uma parte: as tentativas acabam com o disjuntor ainda aberto. E nada disso sai de graça: quando a operadora volta, as cobranças adiadas chegam junto com as novas, e o sistema precisa de folga pra essa onda. Numa API de verdade há mais um cuidado: cada cobrança leva um número próprio (a chave de idempotência), pra uma segunda tentativa não cobrar duas vezes."
		}
	},
	laboratorio: {
		title: "Laboratório de fotos",
		ask: "Revelar as fotos de todo mundo gastando o mínimo.",
		story: [
			"A Revela é um laboratório de fotos online. A pessoa manda as fotos, o sistema revela cada uma (corrige a cor, recorta, gera os tamanhos) e elas aparecem na galeria de quem mandou.",
			"As fotos chegam em álbuns, 4 de uma vez. Revelar é trabalho pesado, e ninguém fica olhando a foto ser revelada: pode demorar um pouco, desde que todas fiquem prontas. Já a galeria tem que abrir rápido.",
			"Aqui as máquinas saem de um catálogo, com núcleos e memória. A ficha técnica diz quanto cada uma dá conta: faça a conta antes de escolher."
		],
		scenario: "O movimento sobe até 6 visitas à galeria e 1,5 foto enviada por segundo. As fotos chegam em álbuns de 4, todas de uma vez.",
		phases: ["Dia de semana", "Fim de semana"],
		hints: [
			"Some os MB por segundo de cada tipo de pedido e divida pela velocidade de cada peça: o resultado é quantos núcleos ela precisa.",
			"Revelar: 1,5 foto por segundo, de 4 MB cada, são 6 MB por segundo. Um worker dá conta de 1 MB por segundo por núcleo, então são 6 núcleos de worker.",
			"Confira a memória: cada foto ocupa 600 MB enquanto está dentro de uma máquina, e um álbum são 4 de uma vez. São 2,4 GB no servidor quando o álbum chega, e de novo no banco quando as 4 ficam prontas juntas."
		],
		lesson: {
			title: "Dimensionar pela conta",
			body: "Capacidade é uma conta: o que chega por segundo, dividido pelo que um núcleo dá conta. A memória é a outra metade: o que está lá dentro ao mesmo tempo, vezes o que cada pedido ocupa. A conta dá o mínimo, e a folga é o que segura o pico. E a família da máquina importa: quem só processa pede núcleo, quem segura muita coisa ao mesmo tempo pede memória. E velocidade tem preço: a galeria espera no banco, atrás das fotos sendo gravadas, e é núcleo a mais nele que abre ela mais rápido. Mas aqui, onde o custo pesa mais, quase nunca paga o que custa."
		}
	},
	embarque: {
		title: "Portão de embarque",
		ask: "Responder rápido quando todo mundo consulta o voo ao mesmo tempo.",
		story: [
			"A Sabiá é uma companhia aérea. No aplicativo, o passageiro consulta o voo (portão, horário, assento) e faz o check-in.",
			"Quando um voo é remarcado, o aviso chega no celular de todo mundo na mesma hora, e todo mundo abre o aplicativo junto: as consultas chegam em rajadas de 10. Passageiro com o embarque fechando não espera.",
			"Aqui a nota premia a resposta rápida: o tempo pesa mais que o custo. E no meio do movimento um servidor cai, como sempre cai."
		],
		scenario: "São 3 consultas por segundo o tempo todo. Aos 8 s um voo é remarcado e entram mais 12 por segundo, em rajadas de 10. Os check-ins são 1,5 por segundo. Aos 14 s, um servidor cai. Pode ser qualquer um: o projeto precisa aguentar a queda de cada um deles.",
		phases: [
			"Embarque normal",
			"Voo remarcado",
			"Um servidor a menos"
		],
		hints: [
			"Uma rajada são 10 consultas de uma vez, e cada uma ocupa um núcleo do servidor por 0,2 s (2 MB, a 10 MB por segundo). Com 10 núcleos, saem todas juntas; com 5, metade espera a outra metade.",
			"Faça a conta dos núcleos sem o seu maior servidor: é assim que o sistema passa a maior parte do pico. Várias máquinas menores perdem menos quando uma cai.",
			"As consultas são sempre dos mesmos poucos voos. Com um cache, quase nenhuma chega no banco, que fica só com os check-ins: cada um ocupa um núcleo dele por 0,5 s."
		],
		lesson: {
			title: "Folga é tempo de resposta",
			body: "Quando os pedidos chegam juntos, quem não acha núcleo livre espera, e essa espera é o tempo de resposta. Capacidade na média não basta: o que decide é quantos núcleos estão livres na hora da rajada, contando com uma máquina a menos. Num sistema em que a resposta rápida é o produto, folga não é desperdício. Mas ela tem um ponto em que para de render: depois que a rajada inteira cabe de uma vez, núcleo a mais só custa."
		}
	},
	matricula: {
		title: "Dia de matrícula",
		ask: "Atender a fila da matrícula mesmo se a maior máquina da prefeitura cair.",
		story: [
			"A prefeitura abre hoje a matrícula das escolas. Cada família preenche o cadastro no portal, e o sistema monta a ficha de matrícula em PDF e grava a matrícula.",
			"Os servidores são os que a prefeitura já comprou, em licitações diferentes: um grande e dois pequenos. Não dá pra trocar nenhum deles. Dá pra comprar mais, mas é dinheiro público.",
			"No ano passado o servidor grande caiu no meio da manhã, e a matrícula parou até o dia seguinte. Este ano a secretaria quer um sistema que continue de pé se isso acontecer de novo."
		],
		scenario: "Quando a matrícula abre, o movimento sobe pra 15 fichas e 2 matrículas por segundo. Aos 15 s, um servidor cai. Pode ser qualquer um: o projeto precisa aguentar a queda de cada um deles.",
		phases: [
			"Antes de abrir",
			"Matrícula aberta",
			"Um servidor a menos"
		],
		hints: [
			"Montar uma ficha ocupa um núcleo por 0,6 s (6 MB, a 10 MB por segundo). A 15 por segundo, são 9 núcleos ocupados. Os três servidores da prefeitura têm 12. Sem o grande, sobram 4.",
			"O balanceador começa em rodízio simples: um pedido pra cada servidor, do tamanho que for. Com os três da prefeitura, cada um recebe 5 fichas por segundo, que pedem 3 núcleos. O pequeno só tem 2: a espera cresce até a memória acabar. Comprar mais dois servidores não salva o pequeno: quando um cai, a parte de cada um ainda pede mais de 2 núcleos. Clique no balanceador pra ver os outros jeitos de dividir.",
			"O rodízio ponderado divide pelos núcleos: um servidor com o dobro de núcleos recebe o dobro de pedidos. Com ele dá pra misturar tamanhos e comprar só o que falta pro dia sem o grande."
		],
		lesson: {
			title: "Faça a conta sem a maior máquina",
			body: "O rodízio simples conta pedidos, não capacidade: com máquinas de tamanhos diferentes, ele afoga a pequena enquanto a grande sobra. O ponderado dá a cada uma a parte que ela aguenta, e é isso que deixa misturar tamanhos. O menos conexões parece esperto, mas também não sabe o tamanho de ninguém: ele equilibra quantos pedidos estão em andamento, e a máquina pequena com a mesma quantidade está mais apertada. Só que dividir bem não basta quando a maior parte da capacidade mora numa máquina só: no dia em que ela cai, falta nas outras. O que se compra é a folga pra esse dia."
		}
	},
	"ultimo-dia": {
		title: "Último dia",
		ask: "Responder a simulação na hora, no meio das declarações de última hora.",
		story: [
			"É o último dia pra entregar a declaração do imposto de renda, e o aplicativo está lotado. Uns simulam quanto vão pagar: é uma conta rápida. Outros entregam a declaração: conferir cada uma prende um núcleo do servidor por mais de 2 segundos.",
			"Quem simula quer a resposta na hora, e é esse tempo que a nota mede. Só que as simulações chegam misturadas com as declarações, e no meio do movimento um servidor cai.",
			"O balanceador começa em rodízio simples. Ele divide os pedidos em partes iguais, mas um pedido não é igual ao outro."
		],
		scenario: "O movimento sobe até 8 simulações e 1,5 declaração por segundo. Aos 12 s, um servidor cai. Pode ser qualquer um: o projeto precisa aguentar a queda de cada um deles.",
		phases: [
			"Manhã",
			"Última hora",
			"Um servidor a menos"
		],
		hints: [
			"Cada declaração ocupa um núcleo por 2,2 s: 0,2 s pra receber e 2 s pra conferir (2 MB, a 1 MB por segundo). A 1,5 por segundo, são uns 3,3 núcleos ocupados o tempo todo. Faça a conta sem o seu maior servidor.",
			"No rodízio, um servidor pode receber duas declarações seguidas enquanto o vizinho só recebe simulações. Numa máquina de 2 núcleos, a simulação que cair ali espera uma declaração terminar.",
			"O menos conexões manda cada pedido pro servidor com menos pedidos em andamento: quem está preso em declarações para de receber. Com ele, várias máquinas pequenas funcionam como uma grande."
		],
		lesson: {
			title: "Pedido não é tudo igual",
			body: "O rodízio divide os pedidos em partes iguais, e isso só é justo quando os pedidos são iguais. Com leves e pesados misturados, um servidor fica preso nos pesados e os leves que caem ali esperam, mesmo com o vizinho livre. O menos conexões olha o que cada servidor está fazendo agora, e desvia. Máquinas maiores também resolvem, porque juntam os núcleos num lugar só, mas a folga pra aguentar uma queda sai mais cara: um servidor grande de reserva custa mais que um pequeno."
		}
	},
	deploy: {
		title: "Deploy de sexta",
		ask: "Continuar vendendo quando um servidor sobe com defeito.",
		story: [
			"A Feirinha é um mercado online. O cliente busca um produto e fecha a compra, e fechar a compra é pesado: prende um núcleo do servidor por mais de 2 segundos.",
			"Toda sexta à tarde o time publica uma versão nova, um servidor de cada vez. Hoje a versão saiu com defeito: o servidor que recebe ela continua no ar, mas devolve erro na hora, até alguém perceber e voltar atrás.",
			"O balanceador já veio em menos conexões, que foi o que funcionou melhor com pedidos leves e pesados. Rode o ensaio e veja o que ele faz com o servidor com defeito."
		],
		scenario: "O movimento sobe até 3 buscas e 3 compras por segundo. Aos 10 s, um servidor recebe a versão com defeito e passa 8 s respondendo erro. Pode ser qualquer um: o projeto precisa aguentar o defeito em cada um deles.",
		phases: [
			"Tarde de sexta",
			"Movimento subindo",
			"Versão com defeito",
			"Versão consertada"
		],
		hints: [
			"O servidor com defeito responde na hora, então quase nunca tem pedido em andamento. Pro menos conexões, isso é o servidor mais livre: ele manda bem mais que a parte dele pra lá.",
			"No rodízio, o servidor com defeito recebe só a parte dele. Com 4 servidores, um quarto dos pedidos daquele trecho dá erro; com 6, um sexto.",
			"Sem o menos conexões, as buscas voltam a esperar atrás das compras. Mais servidores resolvem as duas coisas: sobra núcleo, e a fatia de cada um fica menor."
		],
		lesson: {
			title: "Rápido não é saudável",
			body: "O menos conexões mede ocupação, não saúde. Um servidor que devolve erro na hora nunca acumula pedidos, parece o mais livre e atrai bem mais que a parte dele: o balanceador vira um funil pro defeito. O rodízio não olha nada, e aqui isso protege: ele dá a cada servidor a mesma fatia, então o estrago fica do tamanho de um servidor. Quanto mais servidores, menor a fatia. Num sistema de verdade, o que resolve de vez é o balanceador julgar a saúde pelas respostas, e não só pelo servidor estar no ar."
		}
	},
	resultado: {
		title: "Saiu o resultado",
		ask: "Deixar todo mundo ver a nota, mesmo quando o banco fica lento.",
		story: [
			"É dia de resultado do concurso. Na hora marcada, todo mundo abre o aplicativo e consulta a nota.",
			"No ano passado o banco ficou lento por uns segundos. O aplicativo não recebia resposta em 3 s, achava que tinha falhado e tentava de novo, até 4 vezes. O banco voltou ao normal, mas o sistema não.",
			"Clique nos usuários pra escolher o que o aplicativo faz quando fica sem resposta. É dinheiro público: aqui o custo pesa mais que o tempo."
		],
		scenario: "O movimento sobe até 10 páginas e 5 consultas por segundo. As páginas chegam em lotes de 5. Aos 8 s o banco fica 10 vezes mais lento, por 6 s.",
		phases: [
			"Antes da hora",
			"Saiu a nota",
			"Banco lento",
			"Banco de volta"
		],
		hints: [
			"Abrir uma página ocupa um núcleo do servidor por 0,3 s, e uma consulta por 0,2 s. Com 10 páginas e 5 consultas por segundo, são 4 núcleos só no movimento normal. Quando o banco volta, as consultas repetidas entram nessa conta.",
			"Uma tentativa largada não sai da fila do banco, e a nova vai pro fim da mesma fila. Quem insiste na hora mantém a fila cheia de pedidos que ninguém espera mais.",
			"Com pausas que dobram (3 s, depois 6 s), uma das tentativas chega depois que o banco voltou. Mas ele precisa de núcleo de sobra pra esvaziar o que juntou: no movimento normal as consultas já ocupam 1,25 núcleo dele, e com 2 sobra pouco."
		],
		lesson: {
			title: "Insistir também é carga",
			body: "Cada tentativa a mais é um pedido a mais, e ela chega justo quando o sistema menos aguenta. O banco melhora e encontra uma fila de pedidos que ninguém espera mais: é a tempestade de retentativas (retry storm). Não insistir evita a tempestade, mas deixa na mão quem chegou na hora ruim. O meio do caminho é insistir com pausas que dobram (exponential backoff): o banco ganha tempo pra esvaziar a fila, e uma das tentativas seguintes encontra ele de volta. Num sistema de verdade ainda se sorteia um pouco cada pausa (jitter), pra não voltar todo mundo no mesmo segundo."
		}
	},
	placar: {
		title: "Placar da final",
		ask: "Mostrar o placar pra todo mundo sem derrubar o banco a cada cópia que vence.",
		story: [
			"Um jornal de esportes cobre a final ao vivo. O público inteiro abre as mesmas três telas (placar, lance a lance e estatísticas), e muita gente comenta.",
			"Montar uma tela dá trabalho: o banco lê 12 MB pra entregar 1. Com um cache dá pra montar uma vez e servir pra todo mundo. Mas o jogo muda, e cada cópia só vale por 7 s.",
			"Quando a cópia vence, quem vai buscar a nova? Clique no cache pra escolher. A redação aceita mostrar placar vencido de vez em quando, mas pra no máximo 1 em cada 5 pessoas."
		],
		scenario: "O movimento sobe até 15 telas e 4 comentários por segundo. São sempre as mesmas 3 telas, e cada cópia no cache vale por 7 s.",
		phases: ["Antes do jogo", "Bola rolando"],
		hints: [
			"Montar uma tela ocupa um núcleo do banco por 1,5 s, e chegam 5 pedidos por segundo da mesma tela. Se todo mundo que não acha a cópia for ao banco, são 7 ou 8 montando a mesma coisa ao mesmo tempo, isso se o banco entregar em 1,5 s. Com os núcleos ocupados ele demora mais, e a pilha cresce.",
			"Se um busca e os outros esperam, quem espera ocupa 200 MB de memória do servidor. São 15 pedidos por segundo, e a espera passa de 2 s: o servidor chega a uns 7 GB.",
			"Se os outros recebem a antiga, ninguém espera. Mas enquanto o banco monta a nova, todo mundo recebe placar vencido. Cada comentário prende um núcleo do banco por uns 0,4 s: com poucos núcleos, a tela nova fica na fila atrás deles."
		],
		lesson: {
			title: "A cópia vence pra todo mundo junto",
			body: "Enquanto a cópia vale, o cache segura o movimento. No instante em que ela vence, os pedidos passam direto por ele e caem todos no banco, pra montar a mesma coisa: é o estouro do cache (cache stampede). Deixar um só buscar resolve o banco, e aí a conta muda de lugar. Se os outros esperam, você paga em memória e em tempo de resposta. Se recebem a cópia antiga, ninguém espera, e você paga em placar atrasado. Nenhuma das duas é a certa sempre: depende do que o cliente aceita melhor, esperar ou ver uma coisa um pouco velha."
		}
	},
	rastreio: {
		title: "Cadê minha encomenda",
		ask: "Aguentar a semana do Natal dentro do orçamento.",
		story: [
			"Uma transportadora entra na semana do Natal. Cada cliente consulta a própria encomenda, e os centros de distribuição gravam uma atualização a cada passo do pacote.",
			"No Natal passado o rastreio ficou lento, e muita gente desistiu de esperar. O orçamento deste ano é curto, e banco custa o dobro do preço do catálogo.",
			"A réplica é uma cópia do banco, e também custa o dobro. Ela só responde consulta: as atualizações ficam todas no banco principal, e as consultas se dividem entre os dois na proporção dos núcleos de cada um."
		],
		scenario: "O movimento sobe até 14 consultas e 4 atualizações por segundo. As consultas chegam em lotes de 5.",
		phases: ["Semana comum", "Semana do Natal"],
		hints: [
			"Faça a conta de cada peça no pico. O servidor trata 11 MB por segundo: 1,1 núcleo, então 1 não basta. No banco, cada consulta faz ele ler 2,4 MB, e 14 por segundo são 33,6 MB por segundo: 4,2 núcleos. Cada atualização grava 1 MB, e 4 por segundo são 1 núcleo. Somando, 5,2: não cabe em 4, e o banco de 8 núcleos custa R$ 720.",
			"Com uma réplica são duas contas. O banco fica com todas as atualizações e com a fatia dele das consultas; a réplica, só com a fatia dela. A fatia segue os núcleos: com os dois do mesmo tamanho, metade das consultas vai pra cada um. Por isso o tamanho de cada um importa: um banco pequeno demais não aguenta as atualizações mais a fatia dele, e uma réplica pequena demais deixa consulta demais no banco.",
			"Banco de 4 núcleos e réplica de 2: de cada 6 consultas 4 ficam no banco, 2,8 núcleos, mais 1 das atualizações. São 3,8 de 4, e a réplica fica com 1,4 de 2. As mesmas duas máquinas trocadas custam igual e não passam: o banco de 2 ficaria com 1,4 das consultas e 1 das atualizações. A memória sobra nesta prancha: em cada peça, a máquina mais barata com esses núcleos é a da família Computação."
		],
		lesson: {
			title: "A réplica divide a leitura, não a gravação",
			body: "Quando o banco não dá mais conta, subir a máquina é o caminho simples. Mas o catálogo anda em dobros: de 4 núcleos você pula pra 8 e paga pelos 8, mesmo precisando de pouco mais de 5. A réplica de leitura (read replica) deixa comprar menos. Em troca, ela só lê: toda gravação continua no banco principal. Por isso são duas contas. O principal precisa dar conta da gravação inteira e da fatia dele da leitura; a réplica, só da fatia dela. Aqui a fatia segue os núcleos, e é por isso que trocar as duas de lugar não funciona e que juntar réplicas não alivia a gravação. Num sistema de verdade é você quem escolhe a divisão: dá pra mandar toda a leitura pras réplicas e deixar o principal só com a gravação. E a cópia chega na réplica com um pequeno atraso (replication lag): quem acabou de gravar pode ler o dado antigo por um instante."
		}
	},
	fechamento: {
		title: "Fechamento do mês",
		ask: "Entregar os relatórios do fechamento gastando o mínimo, mesmo com um servidor fora do ar.",
		story: [
			"Um sistema de contabilidade online, usado por escritórios. O mês inteiro os contadores registram lançamentos, e no último dia útil todos pedem os relatórios de fechamento.",
			"Montar um relatório dá trabalho pro banco: ele lê 8 MB pra entregar 1. E o relatório ocupa muito: 1 GB de memória em cada máquina por onde passa, enquanto está lá dentro.",
			"No fechamento passado o sistema recusou relatório o dia inteiro. E hoje um servidor amanheceu fora do ar: o fechamento inteiro roda sem ele. Aqui o custo pesa mais que o tempo."
		],
		scenario: "Antes de o movimento começar, um servidor cai e não volta. Pode ser qualquer um: o projeto precisa aguentar a queda de cada um deles. No fechamento, o movimento sobe até 3 relatórios e 2 lançamentos por segundo.",
		phases: ["Manhã", "Fechamento"],
		hints: [
			"Durante o ensaio, olhe os servidores: os núcleos passam a maior parte do tempo livres, e a memória enche até não caber mais um relatório. Tratar um relatório ocupa um núcleo do servidor por 0,1 s (1 MB, a 10 MB por segundo). O resto do tempo o relatório fica esperando o banco, e esperar não gasta núcleo: gasta memória. Por isso um servidor com o dobro de núcleos e a mesma memória recusa os mesmos pedidos.",
			"A conta da memória: o que chega por segundo, vezes o tempo que cada um passa lá dentro, vezes o que cada um ocupa. São 3 relatórios por segundo, uns 1,5 s dentro do servidor (0,1 s sendo tratado, 1 s do banco montando, e a ida e a volta pelo fio) e 1 GB cada: 4,5 GB, fora a folga do pico. Com um servidor fora do ar, quem sobra segura tudo isso. Máquina de 4 GB não dá.",
			"De 8 GB tem máquina em três famílias: compare os núcleos e o preço de cada uma. O banco é outro caso. Ele também segura os relatórios (3 por segundo, 1 s cada: 3 GB, fora a folga, e com 4 GB ele também recusa), mas trabalha: 3 núcleos pra montar os relatórios e mais meio pros lançamentos. Precisa das duas coisas."
		],
		lesson: {
			title: "Núcleo trabalha, memória segura",
			body: "Quando o sistema recusa pedido, o reflexo é comprar núcleo. Aqui não adianta: o servidor quase não trabalha, ele espera o banco, e cada relatório esperando ocupa 1 GB. Dobrar os núcleos não tira nenhum relatório da memória. A conta da memória é outra: o que chega por segundo, vezes o tempo lá dentro, vezes o que cada pedido ocupa. E a família da máquina sai da proporção entre as duas contas: a de computação tem 1 GB por núcleo, a geral tem 2, a de memória tem 4. Subir de tamanho até achar a memória que falta funciona, mas cobra por núcleos que vão ficar parados: na família de computação nem cabe no orçamento, e na geral cabe, custando mais. O servidor só segura, e sai mais barato na família de memória. O banco monta e segura ao mesmo tempo, na proporção da geral. Na nuvem as máquinas são vendidas assim: em famílias de uso geral, otimizadas pra computação e otimizadas pra memória."
		}
	},
	rotas: {
		title: "Caminhão das seis",
		ask: "Deixar todas as rotas prontas até os caminhões saírem, gastando o mínimo.",
		story: [
			"Uma distribuidora de bebidas abastece centenas de bares e mercados. Todo dia, cada depósito manda a lista de entregas do dia seguinte, e o sistema calcula a rota de cada caminhão. Calcular uma rota é trabalho pesado.",
			"Quase todas as listas chegam juntas, na última hora antes do corte. Mas ninguém precisa da rota na hora: os caminhões só saem às seis da manhã. Por isso a fila já está na folha: o servidor anota a lista, responde que recebeu, e a rota fica pra depois.",
			"O banco, onde cada rota pronta fica guardada, também já está lá. Falta decidir quem tira as rotas da fila, e de que tamanho cada máquina precisa ser. O orçamento é curto: aqui o custo pesa bem mais que o tempo."
		],
		scenario: "No fim da tarde chega 1,5 rota por segundo. Aos 4 s começa a última hora antes do corte: 15 por segundo, até os 7 s. Depois não chega mais nada. O ensaio segue até os 36 s, que é a hora de os caminhões saírem: a rota que não estiver pronta até lá ficou de fora.",
		phases: [
			"Tarde",
			"Pico",
			"Madrugada"
		],
		hints: [
			"Pela conta do pico seriam 30 núcleos de worker: 15 rotas por segundo, de 2 MB cada, a 1 MB por segundo por núcleo. Nem as três maiores máquinas somam isso. Mas a fila guarda o que chega: os workers não precisam acompanhar o pico, só terminar antes dos 36 s.",
			"A conta dos workers é a do prazo: some o trabalho todo (são 51 rotas de 2 MB) e divida pelo tempo que vai do começo da última hora, aos 4 s, até os caminhões saírem, aos 36 s. O resultado é quantos MB por segundo os workers precisam dar conta, e cada núcleo dá conta de 1. Arredonde pra cima: cada rota ainda gasta um pouco mais que a conta, no caminho da fila até o worker, e quem fica devendo não termina.",
			"O servidor é o contrário: quem manda a lista está esperando a resposta, então a conta dele é a do pico, os MB por segundo da última hora divididos pelo que um núcleo dele trata. Cabe numa máquina só: um balanceador na frente soma 0,4 s a cada resposta, e aqui nenhum servidor cai. Já o banco só recebe o que os workers terminam, e não o que chega dos depósitos: veja se ele precisa mesmo do tamanho com que veio."
		],
		lesson: {
			title: "Na frente o pico, atrás o prazo",
			body: "A fila separa o sistema em dois ritmos. Na frente dela alguém espera a resposta: o servidor tem que ser do tamanho do pico. Atrás dela ninguém espera, e a conta muda: é o trabalho todo, dividido pelo tempo que você tem. É assim que 4 núcleos de worker fazem o que, pelo pico, pedia 30. Isso tem nome: nivelamento de carga (load leveling). O banco também fica do lado de trás: ele só vê o que os workers terminam, num ritmo constante, e por isso pode ser pequeno. Worker demais não adianta: o menor banco grava 2 rotas por segundo, e com ele, do sexto núcleo de worker em diante, eles só esperam. Com o menor banco, 5 núcleos ou 8 deixam a última rota pronta na mesma hora. O que se paga pela economia é atraso: com 4 núcleos, a última rota fica pronta uns 25 s depois de chegar. Só serve quando quem pediu pode esperar, e quando a fila guarda tudo o que se acumula: aqui chegam 51 rotas, e nela cabem 80."
		}
	}
};
var advanced = {
	laboratorio: { requests: {
		read: {
			one: "visita",
			many: "visitas",
			female: true
		},
		job: {
			one: "foto",
			many: "fotos",
			female: true
		}
	} },
	embarque: { requests: {
		read: {
			one: "consulta",
			many: "consultas",
			female: true
		},
		write: {
			one: "check-in",
			many: "check-ins"
		}
	} },
	matricula: { requests: {
		static: {
			one: "ficha",
			many: "fichas",
			female: true
		},
		write: {
			one: "matrícula",
			many: "matrículas",
			female: true
		}
	} },
	"ultimo-dia": { requests: {
		static: {
			one: "simulação",
			many: "simulações",
			female: true
		},
		job: {
			one: "declaração",
			many: "declarações",
			female: true
		}
	} },
	deploy: { requests: {
		static: {
			one: "busca",
			many: "buscas",
			female: true
		},
		job: {
			one: "compra",
			many: "compras",
			female: true
		}
	} },
	resultado: { requests: {
		static: {
			one: "página",
			many: "páginas",
			female: true
		},
		read: {
			one: "consulta",
			many: "consultas",
			female: true
		}
	} },
	placar: { requests: {
		read: {
			one: "tela",
			many: "telas",
			female: true
		},
		write: {
			one: "comentário",
			many: "comentários"
		}
	} },
	rastreio: { requests: {
		read: {
			one: "consulta",
			many: "consultas",
			female: true
		},
		write: {
			one: "atualização",
			many: "atualizações",
			female: true
		}
	} },
	fechamento: { requests: {
		read: {
			one: "relatório",
			many: "relatórios"
		},
		write: {
			one: "lançamento",
			many: "lançamentos"
		}
	} },
	rotas: { requests: { job: {
		one: "rota",
		many: "rotas",
		female: true
	} } }
};
var cases = {
	encurtador: {
		title: "Encurtador de links",
		about: "Transformar um endereço comprido num curto, e mandar quem abre o curto pro lugar certo. Muita leitura, pouca gravação.",
		requests: {
			read: {
				one: "acesso",
				many: "acessos"
			},
			write: {
				one: "link novo",
				many: "links novos"
			}
		},
		given: [
			["80 milhões", "de links por mês"],
			["10 acessos", "por link, em média"],
			["2,6 milhões", "de segundos por mês"],
			["1 bilhão", "de bytes em 1 GB"]
		],
		estimates: {
			writes: {
				question: "Quantos links novos por segundo, em média?",
				unit: "por segundo",
				how: "Links novos por mês ÷ segundos de um mês (30 dias × 86.400 segundos).",
				explain: "80 milhões por mês ÷ (30 dias × 86.400 segundos) dá uns 31 por segundo. Arredondar pra 30 basta: o que importa é a ordem de grandeza."
			},
			reads: {
				question: "E quantos acessos por segundo?",
				unit: "por segundo",
				how: "Links novos por segundo × quantas vezes cada link é aberto.",
				explain: "Cada link é aberto umas 10 vezes, então são 10 vezes as gravações: uns 300 por segundo. É um sistema de leitura, e isso decide o desenho."
			},
			storage: {
				question: "Quanto espaço ocupam os links de 5 anos, contando uns 500 bytes por link?",
				unit: "GB",
				how: "Links por mês × 12 meses × 5 anos × bytes por link. No fim, passe de bytes pra GB.",
				explain: "80 milhões × 12 meses × 5 anos dá 4,8 bilhões de links. Vezes 500 bytes, uns 2.400 GB (2,4 TB). Cabe num banco só: o problema aqui é o tráfego, não o tamanho."
			}
		}
	},
	notificacoes: {
		title: "Notificações",
		about: "Mandar avisos pro celular de milhões de pessoas. Mandar é lento, e de vez em quando sai tudo de uma vez.",
		requests: {
			read: {
				one: "consulta",
				many: "consultas",
				female: true
			},
			job: {
				one: "aviso",
				many: "avisos"
			}
		},
		given: [
			["5 milhões", "de avisos por dia"],
			["86.400", "segundos por dia"],
			["1 bilhão", "de bytes em 1 GB"]
		],
		estimates: {
			sends: {
				question: "Quantos avisos por segundo, em média?",
				unit: "por segundo",
				how: "Avisos por dia ÷ segundos de um dia.",
				explain: "5 milhões por dia ÷ 86.400 segundos dá uns 58 por segundo. Arredondar pra 60 basta: o que importa é a ordem de grandeza."
			},
			campaign: {
				question: "E por segundo numa campanha de 75 mil avisos em 5 minutos?",
				unit: "por segundo",
				how: "Avisos da campanha ÷ segundos que ela dura (5 minutos são 300 segundos).",
				explain: "75 mil ÷ 300 segundos dá 250 por segundo: mais de quatro vezes a média. O sistema tem que aguentar esse pico sem ser montado pra ele o dia inteiro."
			},
			storage: {
				question: "Quanto espaço ocupam os avisos de 90 dias, contando uns 200 bytes por aviso?",
				unit: "GB",
				how: "Avisos por dia × 90 dias × bytes por aviso. No fim, passe de bytes pra GB.",
				explain: "5 milhões × 90 dias dá 450 milhões de avisos. Vezes 200 bytes, uns 90 GB. Cabe num banco só: o problema aqui é o ritmo, não o tamanho."
			}
		}
	},
	video: {
		title: "Upload de vídeo",
		about: "Um site de vídeos: muita gente assistindo, alguns enviando. Assistir é entregar arquivo; enviar é trabalho pesado.",
		requests: {
			static: {
				one: "vídeo",
				many: "vídeos"
			},
			read: {
				one: "página",
				many: "páginas",
				female: true
			},
			job: {
				one: "envio",
				many: "envios"
			}
		},
		given: [
			["40 milhões", "de visualizações por dia"],
			["1,3 milhão", "de envios por dia"],
			["86.400", "segundos por dia"],
			["1 milhão", "de MB em 1 TB"]
		],
		estimates: {
			views: {
				question: "Quantas visualizações por segundo, em média?",
				unit: "por segundo",
				how: "Visualizações por dia ÷ segundos de um dia.",
				explain: "40 milhões por dia ÷ 86.400 segundos dá uns 460 por segundo. É disso que o site vive: entregar arquivo."
			},
			uploads: {
				question: "E quantos vídeos enviados por segundo?",
				unit: "por segundo",
				how: "Envios por dia ÷ segundos de um dia.",
				explain: "1,3 milhão por dia ÷ 86.400 dá uns 15 por segundo. São 30 visualizações pra cada envio, mas cada envio dá muito mais trabalho."
			},
			storage: {
				question: "Quanto espaço ocupam os vídeos de um dia, contando uns 50 MB por vídeo?",
				unit: "TB",
				how: "Envios por dia × MB por vídeo. No fim, passe de MB pra TB.",
				explain: "1,3 milhão × 50 MB dá 65 milhões de MB: uns 65 TB por dia. Isso não cabe em banco de dados: os arquivos ficam num armazenamento à parte, e o banco guarda só os dados de cada vídeo."
			}
		}
	},
	loja: {
		title: "Loja em promoção",
		about: "Uma loja online no dia da promoção. Cada tipo de pedido tem o seu caminho, e a última etapa só fecha com todos os tipos de peça na folha.",
		requests: {},
		given: [
			["20 milhões", "de consultas por dia"],
			["3 vezes", "o movimento normal, no maior dia do ano"],
			["2 milhões", "de produtos, com 5 fotos cada"],
			["0,4 MB", "por foto"],
			["86.400", "segundos por dia"],
			["1 milhão", "de MB em 1 TB"]
		],
		estimates: {
			reads: {
				question: "Quantas consultas por segundo, num dia normal?",
				unit: "por segundo",
				how: "Consultas por dia ÷ segundos de um dia.",
				explain: "20 milhões por dia ÷ 86.400 segundos dá uns 230 por segundo. É o movimento de um dia comum, e quase tudo é página de produto e busca."
			},
			peak: {
				question: "E no pico do maior dia do ano?",
				unit: "por segundo",
				how: "O movimento de um dia normal × 3.",
				explain: "Uns 230 por segundo × 3 dá perto de 700 por segundo. É pra esse número que o sistema se dimensiona, e não pra média do dia."
			},
			photos: {
				question: "Quanto espaço ocupam as fotos de todos os produtos?",
				unit: "TB",
				how: "Produtos × fotos por produto × MB por foto. No fim, passe de MB pra TB.",
				explain: "2 milhões × 5 × 0,4 MB dá 4 milhões de MB: uns 4 TB. Arquivo assim não fica no banco nem passa pelo servidor a cada visita: quem entrega é a CDN."
			}
		}
	},
	feed: {
		title: "Feed de rede social",
		about: "A linha do tempo de uma rede social. Cada pessoa lê a sua, e a postagem de alguém famoso vira uma avalanche de entregas.",
		requests: {
			read: {
				one: "leitura",
				many: "leituras",
				female: true
			},
			write: {
				one: "postagem",
				many: "postagens",
				female: true
			},
			job: {
				one: "entrega",
				many: "entregas",
				female: true
			}
		},
		given: [
			["35 milhões", "de leituras por dia"],
			["100", "postagens por segundo"],
			["250", "seguidores por pessoa, em média"],
			["800 mil", "seguidores na conta famosa"],
			["1.000", "seguidores por entrega"],
			["86.400", "segundos por dia"]
		],
		estimates: {
			reads: {
				question: "Quantas leituras da linha do tempo por segundo, em média?",
				unit: "por segundo",
				how: "Leituras por dia ÷ segundos de um dia.",
				explain: "35 milhões por dia ÷ 86.400 segundos dá uns 400 por segundo. E cada uma é diferente da outra: é a linha do tempo de uma pessoa."
			},
			fanout: {
				question: "Cada postagem aparece na linha do tempo de todos os seguidores do autor. Quantas linhas do tempo recebem postagem nova por segundo?",
				unit: "por segundo",
				how: "Postagens por segundo × seguidores por pessoa.",
				explain: "100 postagens × 250 seguidores dá 25 mil linhas do tempo por segundo. Gravar a postagem é uma coisa só, mas entregar é 250 vezes mais trabalho. É por isso que a entrega não pode ficar no caminho do pedido."
			},
			famous: {
				question: "A conta famosa posta. Quantas entregas isso gera?",
				unit: "entregas",
				how: "Seguidores da conta ÷ seguidores por entrega.",
				explain: "800 mil ÷ 1.000 dá 800 entregas, todas de uma vez. No dia a dia são 25 por segundo: uma postagem só vale por mais de meio minuto de movimento normal."
			}
		}
	},
	api: {
		title: "API pública",
		about: "Uma API de pagamentos que as lojas de outras empresas chamam. Quem chama é um programa, e programa insiste: um cliente com defeito e uma operadora lenta mostram o que isso muda.",
		requests: {
			read: {
				one: "consulta",
				many: "consultas",
				female: true
			},
			write: {
				one: "cobrança",
				many: "cobranças",
				female: true
			}
		},
		given: [
			["9 milhões", "de cobranças por dia"],
			["86.400", "segundos por dia"],
			["0,002 s", "entre uma cobrança e outra da loja em laço"],
			["4 s", "de operadora lenta"]
		],
		estimates: {
			writes: {
				question: "Quantas cobranças por segundo, em média?",
				unit: "por segundo",
				how: "Cobranças por dia ÷ segundos de um dia.",
				explain: "9 milhões por dia ÷ 86.400 segundos dá uns 104 por segundo. Arredondar pra 100 basta. E cada uma só fecha depois que a operadora do cartão responde."
			},
			loop: {
				question: "O sistema de uma loja entra em laço e manda uma cobrança a cada 2 milésimos de segundo. Quantas por segundo?",
				unit: "por segundo",
				how: "1 segundo ÷ o intervalo entre duas cobranças, em segundos (2 milésimos de segundo são 0,002 s).",
				explain: "1 ÷ 0,002 dá 500 por segundo: quase cinco vezes as cobranças de todas as outras lojas juntas. Pra atender isso, o sistema teria que dar conta de quase seis vezes mais cobranças, por causa do defeito de um cliente só."
			},
			backlog: {
				question: "A operadora do cartão fica lenta por 4 segundos. Quantas cobranças chegam nesse tempo?",
				unit: "cobranças",
				how: "Cobranças por segundo × segundos de operadora lenta.",
				explain: "Uns 104 por segundo × 4 segundos dá umas 420 cobranças. São as que chegam enquanto a operadora não responde na hora: o que acontece com elas depende do desenho."
			}
		}
	}
};
/** Como tamanho de roupa: P, M, G. O adjetivo concorda com "máquina". */
var SIZES_PT = {
	1: {
		letter: "P",
		name: "pequena"
	},
	2: {
		letter: "M",
		name: "média"
	},
	4: {
		letter: "G",
		name: "grande"
	}
};
var TIERS_PT = {
	tutorial: {
		name: "Tutorial",
		about: "Montar, ligar, rodar o ensaio e trocar o tamanho da máquina."
	},
	junior: {
		name: "Júnior",
		about: "Crescer: várias máquinas atrás de um balanceador, e folga pra uma cair."
	},
	pleno: {
		name: "Pleno",
		about: "Tirar carga do gargalo: cache, fila e CDN."
	},
	senior: {
		name: "Sênior",
		about: "A queda do banco, as falhas que vêm de fora e, por último, o projeto completo."
	}
};
var pt = {
	locale: "pt",
	tag: "pt-BR",
	language: "Português",
	meta: {
		title: "Drawn to Scale",
		description: "Um jogo de projeto de sistemas: monte a arquitetura com peças, rode um ensaio de carga e veja onde ela quebra."
	},
	format,
	pieces,
	pieceName: name,
	requests: {
		read: {
			one: "consulta",
			many: "consultas",
			female: true
		},
		write: {
			one: "compra",
			many: "compras",
			female: true
		},
		static: {
			one: "foto",
			many: "fotos",
			female: true
		},
		job: {
			one: "nota fiscal",
			many: "notas fiscais",
			female: true
		}
	},
	sizes: SIZES_PT,
	tiers: TIERS_PT,
	requirement: {
		label(req, requests) {
			switch (req.type) {
				case "success": {
					const ws = (req.kinds ?? []).map((k) => requests[k]);
					if (!ws.length) return `${rate(req.min)} dos pedidos atendidos`;
					return `${rate(req.min)} ${ws.map(ofThePlural).join(" e ")} ${ws.every((w) => w.female) ? "atendidas" : "atendidos"}`;
				}
				case "p95": {
					const w = req.kinds?.length === 1 ? requests[req.kinds[0]] : null;
					return w ? `95% ${ofThePlural(w)} ${agree(w, "respondid")} em até ${seconds(req.max)}` : `95% das respostas em até ${seconds(req.max)}`;
				}
				case "fresh": return `${rate(req.min)} ${ofThePlural(requests.read)} em dia`;
				case "jobs": return req.min >= 1 ? `${cap(agree(requests.job, "tod"))} ${thePlural(requests.job)} ${agree(requests.job, "pront")} até o fim` : `${rate(req.min)} ${ofThePlural(requests.job)} ${agree(requests.job, "pront")}`;
				case "partner": return `${cap(agree(requests.write, "tod", false))} ${requests.write.one} passa pelo ${pieces.partner.name}`;
				case "budget": return `Custar até ${money(req.max)} por mês`;
			}
		},
		note: (req) => req.type === "budget" ? "soma do custo das peças na folha" : req.type === "fresh" ? "o resto pode ser cópia vencida do cache" : req.type === "partner" ? "por um fio direto ou por um disjuntor" : null,
		value: (type, value) => requirementValue(format, type, value),
		summary: ({ type, value }) => type === "success" ? `${rate(value)} atendidos` : type === "fresh" ? `${rate(value)} em dia` : requirementValue(format, type, value)
	},
	event,
	cause,
	mark,
	explain,
	advise,
	same(others) {
		if (others.length > 3) return `O mesmo em outras ${others.length} peças iguais: mais ${others.reduce((sum, o) => sum + o.count, 0)} ao todo.`;
		return `O mesmo com ${format.list(others.map((o) => `${the(o.piece)} (${o.count})`))}.`;
	},
	idle(nodes) {
		const names = cap(format.list(nodes.map(the)));
		return nodes.length === 1 ? `${names} não recebeu nenhum pedido.` : `${names} não receberam nenhum pedido.`;
	},
	unhelpful(item, design) {
		const N = The(design.nodes[item.node]);
		switch (item.why) {
			case "no-cut": return `${N} deixou passar todos os ${item.passed} pedidos: neste ensaio não veio ninguém pra cortar.`;
			case "no-hit": return `${N} só tinha a resposta guardada em ${item.hits} de ${item.of} pedidos: aqui quase nada se repete.`;
			case "never-open": return `${N} não abriu nenhuma vez: o serviço de fora não travou neste ensaio.`;
			case "spare": return `${N} não fez falta: o ensaio refeito sem essa peça atendeu ${item.ok === item.with ? `os mesmos ${item.ok} de ${item.total} pedidos` : `${item.ok} de ${item.total} pedidos, contra ${item.with} com ela na folha`}.`;
		}
	},
	notice(n) {
		switch (n.type) {
			case "wire-refused": return refusal(n.why);
			case "wire-moved": return `Os usuários só conhecem um endereço: o fio saiu de ${n.from ? name(n.from) : "outra peça"} e foi pra ${name(n.to)}.`;
			case "none-left": return `Não há mais ${pieces[n.kind].name} disponível nesta prancha.`;
			case "fixed": return `${name(n.piece)} já fazia parte do projeto: dá pra mover e religar, não pra tirar.`;
			case "resized": {
				const spec = specOf({
					kind: n.piece.kind,
					size: n.size
				});
				return `${The(n.piece)} agora é uma máquina ${SIZES_PT[n.size].name}: ${spec.slots} vagas, ${money(spec.cost)} por mês.`;
			}
			case "size-limit": return n.max ? `${The(n.piece)} já é do maior tamanho que existe.` : `${The(n.piece)} já é do menor tamanho.`;
			case "no-size": return "Só servidor, banco e réplica têm tamanho de máquina.";
			case "bad-link": return "Este link não leva a nenhuma prancha. O jogo abriu normalmente.";
			case "path-swapped": return n.count > 1 ? `Os servidores agora ${n.direct ? "chamam o serviço de fora direto" : "passam pelo disjuntor"}: os fios ${n.direct ? "do disjuntor" : "diretos"} saíram. Um servidor usa um caminho só.` : `${The(n.piece)} agora ${n.direct ? "chama o serviço de fora direto" : "passa pelo disjuntor"}: o fio ${n.direct ? "do disjuntor" : "direto"} saiu. Um servidor usa um caminho só.`;
		}
	},
	levels,
	cases,
	advanced,
	bench: {
		region: "Ensaio de carga",
		run: "Rodar ensaio",
		pause: "Pausar",
		resume: "Continuar",
		again: "Ver de novo",
		spaceKey: "Espaço",
		playback: "Reprodução do ensaio",
		prevEvent: "Evento anterior",
		prevEventHint: "Evento anterior (seta pra esquerda)",
		nextEvent: "Próximo evento",
		nextEventHint: "Próximo evento (seta pra direita)",
		speed: "Velocidade",
		skip: "Pular pro laudo",
		back: "Voltar ao desenho",
		crash: "queda",
		fault: "defeito",
		slow: "lentidão",
		bot: "robô",
		repeat: "tentativa repetida",
		old: "cópia vencida",
		legend: "Legenda dos pedidos",
		request: "pedido indo",
		reply: "resposta",
		error: "erro"
	},
	voice: {
		passed: "Aprovado. O projeto cumpriu tudo que precisava.",
		failed: "Reprovado. As anotações em vermelho mostram onde os pedidos se perderam.",
		failedCost: (cost, max) => `Reprovado. O site aguentou, mas o projeto custa ${cost} e o orçamento é de ${max}.`,
		failedTime: "Reprovado. As anotações em vermelho mostram onde os pedidos ficaram esperando.",
		failedOld: "Reprovado. Saiu cópia vencida demais: a anotação em vermelho mostra de onde.",
		started: "O ensaio começou.",
		watched: (piece, passed) => `Com problema ${inThe(piece)}, o projeto ${passed ? "" : "não "}aguentou.`,
		untouched: "Monte o sistema e teste se ele aguenta a carga.",
		passedKeepGoing: "Aprovado. Dá pra continuar mexendo pra gastar menos.",
		ready: "Quando o desenho estiver pronto, rode o ensaio."
	},
	board: {
		region: "Folha de desenho",
		tools: "Edição do desenho",
		undo: "Desfazer",
		undoHint: "Desfazer (Ctrl+Z)",
		redo: "Refazer",
		redoHint: "Refazer (Ctrl+Shift+Z)",
		reset: "Recomeçar",
		resetHint: "Voltar ao desenho original desta prancha",
		names: "Nomes",
		namesHint: "Mostrar as peças com o nome que cada serviço tem na AWS, no Google Cloud ou na Azure. Só o nome muda.",
		namesPlain: "Padrão",
		namesTitle: "Nomes das peças",
		serverExample: plain.server.label,
		alias(kind) {
			const chosen = provider.get();
			if (!chosen || !aliasOf(kind, "pt")) return null;
			const at = {
				aws: "na AWS",
				gcp: "no Google Cloud",
				azure: "na Azure"
			}[chosen];
			return `É ${GENDER[kind]} ${plain[kind].name} do jogo, com o nome que tem ${at}.`;
		},
		drawingOnly: "Só desenho",
		drawingOnlyHint: "Esconder os nomes embaixo das peças. Eles aparecem ao passar o mouse ou escolher a peça.",
		wire: (from, to) => `Ligação de ${from} pra ${to}`,
		cut: (from, to) => `Desligar ${from} de ${to}`,
		linkRest: (count, kind) => {
			const [one, many] = kind === "worker" ? ["worker", "workers"] : ["servidor", "servidores"];
			return count === 1 ? `Ligar o outro ${one} também` : `Ligar os outros ${count} ${many} também`;
		},
		cutSimilar: (others) => others === 1 ? "Tirar este fio e o outro igual" : `Tirar este fio e os outros ${others} iguais`,
		linkHint: "Toque na bolinha ou arraste um fio até outra peça.",
		choose: (name, count) => `${name} · ${count} ${count === 1 ? "opção" : "opções"}`,
		several: (key) => `Segure ${key} pra marcar várias`,
		markedSeveral: (count, key) => `${count} ${count === 1 ? "marcada" : "marcadas"}: solte ${key} pra ligar`,
		noTarget: (name) => `${name} · Sem opções de ligação`,
		cancelLink: "Cancelar",
		keyboard: "L para ligar, setas para escolher, Enter para confirmar e Esc para cancelar.",
		candidate: (name) => `Ligar com ${name}`,
		empty: ["Escolha uma peça ou arraste pra folha.", "Toque na bolinha e depois na outra peça, ou arraste um fio."]
	},
	notes: {
		brief: "Pedido e dicas",
		report: "Ver laudo",
		detail: (name) => `Detalhes de ${name}`,
		region: "Notas da prancha",
		sheet: (number, total, tier) => `Prancha ${number} de ${total}, nível ${TIERS_PT[tier].name.toLowerCase()}`,
		needs: "O projeto precisa",
		met: "cumprido",
		unmet: "não cumprido",
		stampWord: (passed) => passed ? "APROVADO" : "REPROVADO",
		revision: (n) => `revisão ${n}`,
		stamp: (passed, n) => `${passed ? "Projeto aprovado" : "Projeto reprovado"} na revisão ${n}.`,
		stage: (number, total) => `Entrevista, etapa ${number} de ${total}`,
		advanced: (number, total) => `Modo avançado, prancha ${number} de ${total}`
	},
	brief: {
		estimates: "As contas",
		estimatesOpen: "Fazer as contas",
		estimatesReview: "Rever as contas",
		estimatesOptional: "Treino opcional, sem nota",
		estimatesProgress: (n, total) => `${n} de ${total} conferidas`,
		estimatesLead: "Use os dados para estimar o tamanho do sistema. É treino, sem nota.",
		estimatesGiven: "Dados",
		estimateHow: "Como faço essa conta?",
		estimateMargin: "Vale de metade até o dobro do valor de referência.",
		estimateInvalid: "Digite um número.",
		check: "Conferir",
		estimateDone: "Voltar à prancheta",
		estimateOk: (answer) => `Dentro da margem · ≈ ${answer}`,
		estimateOff: (answer) => `Fora da margem · ≈ ${answer}`,
		scenario: "No ensaio",
		hints: "Dicas",
		askHint: "Pedir uma dica",
		askAnother: "Pedir outra dica",
		revisions: "Revisões",
		approved: "aprovado",
		rejected: "reprovado",
		best: "melhor",
		bestRow: "Melhor",
		onSheet: "na folha",
		points: (points) => `nota ${points}`,
		seeRevision: (n) => n === null ? "Abrir na folha o desenho da melhor aprovação" : `Abrir na folha o desenho da revisão ${n}`
	},
	detail: {
		close: "Fechar os detalhes da peça",
		stock: (cost, left) => `${cost} por mês cada. ${left > 0 ? `${count(left, "disponível", "disponíveis")} nesta prancha.` : "Não há mais nesta prancha."}`,
		made: "Pedidos feitos",
		received: "Recebeu",
		refused: "Recusou",
		lost: "Perdeu fora do ar",
		answered: "Respondeu sem buscar adiante",
		resent: "Mandados de novo",
		again: "Eram tentativas repetidas",
		same: "Pediam o que outro já buscava",
		old: "Entregou de cópia vencida",
		longestLine: "Maior fila de espera",
		fixed: "Já fazia parte do projeto: dá pra mover e religar, não pra tirar.",
		remove: "Remover peça",
		size: "Tamanho da máquina",
		sizeSlots: (slots) => `${slots} vagas`,
		sizeNote: "Máquina maior atende mais ao mesmo tempo, sem mexer no desenho. Mas o preço sobe mais rápido que as vagas.",
		sizes: (entries) => `Tamanhos: ${format.list(entries)}.`
	},
	diary: {
		title: "Diário do ensaio",
		watch: (piece) => `Falha ${inThe(piece)}`,
		seek: "Ir para este instante"
	},
	report: {
		title: "O que aconteceu",
		allServed: (total) => `Nenhum pedido se perdeu: os ${total} foram atendidos.`,
		overBudget: (cost, max) => `Mas o projeto custa ${cost} por mês, e o orçamento é de ${max}. Falta achar o que dá pra tirar ou diminuir sem deixar de atender.`,
		lost: (lost, total) => `${count(lost, "pedido se perdeu", "pedidos se perderam")} de ${total}.`,
		unfinished: "Todos os pedidos foram aceitos, mas nem tudo ficou pronto.",
		slow: (loss) => ({
			none: "Mas parte das respostas demorou mais do que a prancha pede.",
			tolerated: "Isso a prancha tolera. O que ela não aceita é a demora das respostas.",
			failed: "E parte das respostas demorou mais do que a prancha pede."
		})[loss],
		old: (loss) => ({
			none: "Mas saiu mais cópia vencida do que a prancha aceita.",
			tolerated: "Isso a prancha tolera. O que ela não aceita é tanta cópia vencida.",
			failed: "E saiu mais cópia vencida do que a prancha aceita."
		})[loss],
		tolerated: "Está dentro do que a prancha tolera: o projeto passou.",
		toleratedCase: "Está dentro do que a prancha tolera: neste ensaio o projeto aguentou.",
		sameWay: "A saída é a mesma de cima.",
		cases: (fault) => fault ? "O defeito vai pra um servidor de cada vez, e vale o pior caso." : "O ensaio derruba um servidor de cada vez, e vale o pior caso.",
		pick: "Escolha um pra assistir.",
		caseResult: (passed) => passed ? "aguentou" : "não aguentou",
		worst: "pior",
		watch: "Assistir a este ensaio",
		openSheet: (number) => `Abrir a prancha ${number}`,
		nextStage: (number) => `Seguir pra etapa ${number}`,
		caseDone: "Entrevista concluída. Esse desenho responde as perguntas que costumam vir com esse caso.",
		bestScore: (points, n) => n === null ? `Sua melhor nota nesta prancha é ${points}.` : `Sua melhor nota nesta prancha é ${points}, na revisão ${n}.`,
		isBestScore: "É a sua melhor nota nesta prancha.",
		bestResult: (medal, cost, n) => {
			return `Seu melhor resultado nesta prancha: ${medal ? `${{
				gold: "medalha de ouro",
				silver: "medalha de prata",
				bronze: "medalha de bronze"
			}[medal]}, ` : ""}custando ${cost}${n === null ? "" : `, na revisão ${n}`}.`;
		},
		seeBest: "Ver esse desenho",
		promoted: (from, to) => `Nível ${TIERS_PT[from].name.toLowerCase()} concluído. Você subiu pro nível ${TIERS_PT[to].name.toLowerCase()}.`,
		end: "Era a última prancha. O projeto da PãoJá está entregue."
	},
	review: {
		title: (n) => n === null ? "Desenho da sua melhor aprovação" : `Desenho da revisão ${n}`,
		back: "Voltar pro meu desenho",
		keep: "Continuar a partir deste"
	},
	parts: {
		title: "Peças",
		none: "Nenhuma peça nova nesta prancha. Dá pra trocar o tamanho das que já estão na folha.",
		left: (left, total) => `${left} de ${total}`,
		describe: (piece, left, total, cost) => `${piece}: ${left} de ${total} disponíveis, ${cost} cada. Acrescentar à folha.`
	},
	piece: {
		down: "fora do ar",
		faulty: "com defeito",
		slow: "lento",
		breaker: {
			closed: "fechado",
			open: "aberto",
			testing: "meio aberto"
		},
		cut: (n) => `cortou ${n}`,
		load: (busy, slots, waiting) => `${busy} de ${slots} vagas ocupadas, ${waiting} esperando`,
		primary: "principal",
		empty: "vazio",
		hits: (percent) => `acerta ${percent}%`,
		held: (n) => `${n} esperando`,
		queued: (n) => `${n} na fila`,
		customers: "clientes",
		outside: "de fora",
		describe: (piece, down, size) => `${piece}${size > 1 ? `, máquina ${SIZES_PT[size].name}` : ""}${down ? ", fora do ar" : ""}`
	},
	block: {
		region: "Carimbo da prancha",
		project: "Projeto",
		projectName: "PãoJá, entrega de pão",
		sheet: "Prancha",
		of: (a, b) => `${a} de ${b}`,
		approved: "Aprovadas",
		nav: "Pranchas",
		previous: "Prancha anterior",
		next: "Próxima prancha",
		nextLocked: "Aprove esta prancha pra abrir a próxima",
		all: "Pranchas",
		allHint: "Ver todas as pranchas do projeto",
		language: "Idioma",
		github: "Código do jogo no GitHub",
		linkedin: "Gustavo Aragão no LinkedIn",
		install: "Instalar",
		installHint: "Instalar o jogo como app: abre direto da tela inicial e joga sem internet.",
		installIos: {
			title: "Pra instalar no iPhone ou iPad:",
			steps: [
				"No Safari, toque em Compartilhar (o quadrado com a seta pra cima).",
				"Escolha \"Adicionar à Tela de Início\".",
				"Toque em \"Adicionar\"."
			]
		},
		interview: "Entrevista",
		stage: "Etapa"
	},
	machines: {
		family: {
			general: "Geral",
			compute: "Computação",
			memory: "Memória"
		},
		spec: (vcpu, gb) => `${count(vcpu, "núcleo", "núcleos")} e ${gb} GB de memória`,
		short: (vcpu, gb) => `${vcpu} · ${gb} GB`,
		pick: "Máquina",
		pickKey: "núcleos · memória",
		pickNote: "Mais núcleos processam mais pacotes ao mesmo tempo. Mais memória segura mais pacotes dentro da máquina.",
		from: (cost) => `desde ${cost}`,
		stock: (cost, left) => `A partir de ${cost} por mês, conforme a máquina. ${left > 0 ? `${count(left, "disponível", "disponíveis")} nesta prancha.` : "Não há mais nesta prancha."}`,
		facts(kind, m, packets) {
			const cores = count(m.vcpu, "núcleo", "núcleos");
			const mbps = (speed) => `${format.number(speed * m.vcpu)} MB por segundo`;
			const memory = `Tem ${m.gb} GB de memória.`;
			switch (kind) {
				case "server": return [`Trata ${mbps(SPEED.handle)}: ${SPEED.handle} por núcleo, com ${cores}.`, `${memory} Cada pedido ocupa a dele enquanto está aqui dentro, inclusive esperando o banco.`];
				case "db": return [`Lê ${mbps(SPEED.read)} e grava ${format.number(SPEED.write * m.vcpu)}: ${SPEED.read} e ${SPEED.write} por núcleo, com ${cores}.`, memory];
				case "replica": return [
					`Lê ${mbps(SPEED.read)}: ${SPEED.read} por núcleo, com ${cores}. Não grava: só assume as gravações se o banco principal cair.`,
					"Divide as leituras com o banco na proporção dos núcleos de cada um.",
					memory
				];
				case "worker": return [`Processa ${mbps(SPEED.job)} de tarefas: ${SPEED.job} por núcleo, com ${cores}.`, `${memory} Cada tarefa ocupa a dela até o resultado ser gravado no banco.`];
				case "cache": return packets.read ? [`Guarda até ${format.number(Math.floor(memoryOf(m) / packets.read.mb))} respostas: ${m.gb} GB de memória, ${format.number(packets.read.mb)} MB por resposta.`] : [memory];
				default: return [];
			}
		},
		load: (busy, cores, memory) => `${busy} de ${count(cores, "núcleo ocupado", "núcleos ocupados")}, memória em ${memory}%`,
		peakMemory: "Pico de memória",
		memoryOf: (used, total) => `${format.number(used / 1e3)} GB de ${format.number(total / 1e3)} GB`,
		mb: (value) => `${format.number(value)} MB`,
		sheet: {
			open: "Ficha técnica",
			title: "Ficha técnica",
			lead: "No modo avançado dá pra fazer a conta antes de testar. São duas contas, uma de núcleos e uma de memória.",
			rules: [
				"Núcleos: cada núcleo atende um pacote por vez. Some os MB por segundo que chegam e divida pela velocidade de um núcleo: o resultado é quantos núcleos a peça precisa.",
				"Memória: todo pacote dentro da máquina ocupa memória, esteja sendo processado, esperando um núcleo ou esperando o banco responder. Sem memória livre, a máquina recusa.",
				"Esperar o banco não gasta núcleo, só memória. Por isso banco lento enche a memória do servidor.",
				"A conta dá o mínimo. No pico, quem está no limite acumula espera: deixe folga."
			],
			catalog: "Máquinas",
			columns: {
				machine: "Máquina",
				cores: "Núcleos",
				memory: "Memória",
				cost: "Por mês"
			},
			managed: "Banco e réplica custam o dobro na mesma máquina. CDN, balanceador e fila têm preço fixo. Nas contas, 1 GB são 1.000 MB.",
			speeds: "Quanto um núcleo dá conta",
			speed: {
				handle: "Servidor, tratando um pedido",
				read: "Banco ou réplica, numa leitura",
				write: "Banco, numa escrita",
				job: "Worker (ou servidor sem fila), numa tarefa pesada",
				lookup: "Cache, numa consulta"
			},
			perSecond: (mb) => `${format.number(mb)} MB/s`,
			close: "Fechar"
		},
		packets: {
			title: "Os pacotes",
			columns: {
				kind: "Pedido",
				size: "Tamanho",
				memory: "Memória",
				scan: "Banco lê"
			},
			note: "O tamanho é o que gasta núcleo. A memória é o que o pacote ocupa enquanto está dentro de uma máquina.",
			scan: "Pra montar a resposta, o banco lê mais do que ela pesa. É essa leitura que gasta o núcleo dele."
		},
		locked: "Esta máquina já está comprada: não dá pra trocar."
	},
	balance: {
		pick: "Como distribui os pedidos",
		names: {
			round: "Rodízio",
			weighted: "Rodízio ponderado",
			least: "Menos conexões"
		},
		short: {
			round: "rodízio",
			weighted: "ponderado",
			least: "menos conexões"
		},
		does: {
			round: "Um pedido pra cada servidor, em ordem, do tamanho que for.",
			weighted: "Cada servidor recebe em proporção aos núcleos da máquina dele.",
			least: "Cada pedido vai pro servidor com menos pedidos em andamento."
		},
		note: "Trocar não custa nada. Todo balanceador novo começa em rodízio.",
		sheet: "O balanceador"
	},
	retry: {
		pick: "Quando o aplicativo fica sem resposta",
		names: {
			now: "Tenta na hora",
			never: "Não tenta de novo",
			wait: "Espera cada vez mais"
		},
		short: {
			now: "tenta na hora",
			never: "não insiste",
			wait: "espera e tenta"
		},
		does: {
			now: "Ficou sem resposta, ou deu erro: manda de novo no mesmo instante.",
			never: "Mostra o erro na tela, e a pessoa fica sem resposta.",
			wait: "Faz uma pausa antes de mandar de novo. Cada pausa é o dobro da anterior."
		},
		note: "Trocar não custa nada. O aplicativo começa tentando na hora.",
		sheet: "O aplicativo dos usuários",
		facts: ({ retry }) => retry ? [
			`O aplicativo espera ${seconds(retry.answer * 1e3)} pela resposta`,
			`São até ${retry.tries} tentativas ao todo`,
			`A primeira pausa, se tiver, é de ${seconds(retry.pause * 1e3)}`,
			`A pessoa desiste depois de ${seconds(retry.patience * 1e3)}`
		] : []
	},
	refill: {
		pick: "Quando a cópia vence",
		names: REFILL_NAMES,
		short: {
			all: "todos buscam",
			one: "um busca",
			stale: "usa a antiga"
		},
		does: {
			all: "Quem chega e não acha cópia em dia vai ao banco, mesmo que outro já tenha ido.",
			one: "Só o primeiro vai ao banco. Os outros esperam a cópia nova chegar.",
			stale: "Só o primeiro vai ao banco. Enquanto isso, os outros recebem a cópia vencida."
		},
		note: "Trocar não custa nada. Todo cache novo começa com todos buscando.",
		sheet: "O cache",
		facts: ({ expires }) => expires ? [`Cada cópia vale por ${seconds(expires * 1e3)}`] : []
	},
	score: {
		name: "Nota",
		value: (points) => `${format.number(points)} ${points === 1 ? "ponto" : "pontos"}`,
		time: "Tempo",
		cost: "Custo",
		part: (value, limit, points, weight) => `${value} de ${limit}: ${format.number(points)} pontos, com peso de ${format.number(weight * 100)}%`,
		brief: (time, cost, timeLimit, costLimit) => `Aqui o projeto aprovado ganha uma nota: o tempo de resposta pesa ${format.number(time * 100)}% e o custo, ${format.number(cost * 100)}%. Cada parte vale de 0 a 100 pontos, contados a partir do limite (${timeLimit} e ${costLimit}): no limite vale 0, na metade dele vale 50.`
	},
	rank: {
		title: "Classificação",
		place: (position, total) => `${position}º de ${total}`,
		standing: (place) => `Você está em ${place}.`,
		medalNote: {
			gold: "Entre os 10% de melhor nota.",
			silver: "Entre os 35% de melhor nota.",
			bronze: "Aprovada. Suba a nota pra passar à frente."
		},
		dropped: (was) => `Você tinha a ${was.toLowerCase()}: alguém mandou uma solução melhor.`,
		reference: (points) => `A solução de referência do jogo faz ${points}. Ela não entra na disputa.`,
		referenceName: "Referência do jogo",
		empty: "Ninguém mandou uma solução ainda. A primeira nota pode ser a sua.",
		signIn: "Entre e rode o ensaio pra sua nota entrar na classificação.",
		notYet: "Aprove esta prancha pra sua nota entrar na classificação.",
		you: "você",
		hidden: "Aqui os desenhos ficam guardados: só as notas aparecem.",
		columns: {
			place: "Posição",
			who: "Quem",
			points: "Nota",
			time: "Tempo",
			cost: "Custo"
		}
	},
	profile: {
		title: "Suas soluções",
		open: "Ver suas soluções",
		lead: "A melhor solução que você mandou em cada prancha, e onde ela está hoje.",
		advanced: "Modo avançado",
		sheets: "Pranchas",
		cases: "Entrevistas",
		empty: "Você ainda não mandou nenhuma solução. Aprove uma prancha e ela aparece aqui.",
		stale: "A prancha mudou depois. Rode o ensaio de novo pra ela voltar a valer.",
		go: "Abrir a prancha",
		loading: "Carregando suas soluções…",
		failed: "Não deu pra carregar suas soluções agora."
	},
	medals: {
		name: {
			gold: "Medalha de ouro",
			silver: "Medalha de prata",
			bronze: "Medalha de bronze"
		},
		goal: (success, cost) => success ? `${success} dos pedidos atendidos, custando até ${cost}` : `custar até ${cost}`,
		note: (medal, goal) => medal === "gold" ? `O ouro pede ${goal}: é o melhor que encontramos pra esta prancha.` : medal === "silver" ? `O ouro pede ${goal}. Falta pouco.` : `O ouro pede ${goal}. Dá pra chegar perto?`
	},
	share: {
		button: "Compartilhar",
		hint: "Compartilhar o jogo",
		title: "Compartilhar",
		copy: "Copiar link",
		copied: "Copiado!",
		linkedinNote: "O LinkedIn abre com o post escrito: é só publicar. Se vier vazio, cole: a frase vai copiada.",
		pasteOnLinkedin: "Se o post vier vazio, cole: a frase já está copiada.",
		game: "Drawn to Scale: um jogo de projeto de sistemas no navegador. Você monta a arquitetura com peças e vê os pedidos passando por ela.",
		result: ({ sheet, medal, success, cost, points }) => {
			const won = {
				gold: "a medalha de ouro",
				silver: "a medalha de prata",
				bronze: "a medalha de bronze"
			};
			if (points) return `Fiz ${points} pontos na prancha "${sheet}" do Drawn to Scale, um jogo de projeto de sistemas. Dá pra fazer melhor?`;
			const how = `${success} dos pedidos atendidos, custando ${cost} por mês`;
			return medal ? `Ganhei ${won[medal]} na prancha "${sheet}" do Drawn to Scale, um jogo de projeto de sistemas: ${how}. Dá pra fazer melhor?` : `Aprovei a prancha "${sheet}" do Drawn to Scale, um jogo de projeto de sistemas: ${how}. Dá pra fazer melhor?`;
		},
		card: {
			served: (rate) => `${rate} dos pedidos atendidos`,
			perMonth: (money) => `${money} por mês`,
			title: (sheet) => `${sheet}: aprovado no Drawn to Scale`,
			description: "Um jogo de projeto de sistemas no navegador: monte a arquitetura com peças e veja se ela aguenta. Dá pra fazer melhor?"
		}
	},
	support: {
		title: "Apoie o projeto",
		lead: "Curtiu? O jogo é aberto e de graça. Se quiser mandar um agrado pra quem fez, fique à vontade: um cafezinho, uns R$ 5, já faz o dia.",
		pix: "Pix:",
		copy: "Copiar chave",
		copied: "Copiada",
		scan: "Aponte a câmera do celular ou abra o app do banco e leia o QR code. No celular, copie o código e cole na área Pix do app.",
		copyCode: "Copiar código Pix",
		codeCopied: "Código copiado",
		card: "Prefere cartão? A página de pagamento abre em outra aba.",
		link: "Apoiar pelo cartão",
		cardHere: "Prefere cartão? Dá pra pagar aqui mesmo, sem sair do jogo."
	},
	donate: {
		title: "Apoiar pelo cartão",
		lead: "Escolha o valor. O pagamento é feito pelo Stripe: o jogo não vê nem guarda os dados do cartão.",
		currency: "Moeda",
		currencies: {
			brl: "Real",
			usd: "Dólar"
		},
		amounts: "Valor",
		other: "Outro valor",
		range: (min, max) => `De ${min} a ${max}, sem centavos.`,
		next: (amount) => `Continuar com ${amount}`,
		paying: (amount) => `Apoio de ${amount}`,
		change: "Trocar o valor",
		opening: "Abrindo o pagamento…",
		doneTitle: "Muito obrigado!",
		done: "O pagamento foi aprovado. Seu apoio fez o dia de quem fez o jogo.",
		checking: "Conferindo o pagamento…",
		unpaid: "O pagamento não aparece como concluído. Se quiser, tente de novo.",
		retry: "Tentar de novo",
		close: "Fechar",
		elsewhere: "Abrir a página de pagamento em outra aba",
		errors: {
			off: "O apoio pelo cartão está desligado no momento.",
			"too-many": "Muitas tentativas em pouco tempo. Espere um minuto e tente de novo.",
			blocked: "O formulário do Stripe não carregou. Um bloqueador de anúncios pode estar barrando: libere este site e tente de novo.",
			failed: "Não deu pra abrir o pagamento agora. Tente de novo em instantes."
		}
	},
	guide: {
		intro: "Nas duas primeiras pranchas, você põe o site da PãoJá no ar e aprende a atender o triplo de visitas.",
		how: "Como jogar",
		start: "Começar tutorial",
		skip: "Pular tutorial",
		replay: "Rever tutorial",
		practice: "Treine em uma cópia sem alterar seu projeto.",
		leave: "Voltar ao projeto",
		finish: "Concluir tutorial",
		part: (n) => `Tutorial · Prancha ${n}/2`,
		removeInPanel: "Experimente “Remover peça” no fim da ficha. No próximo passo, vamos trazer o servidor de volta.",
		text: {
			server: "Escolha o Servidor na bancada. Ele vai receber os pedidos dos usuários.",
			move: "Arraste o Servidor A pelo meio da peça para mudar sua posição. As setas do teclado também funcionam.",
			remove: "Arraste o Servidor A até a lixeira que aparece na prancheta. No teclado, selecione a peça e use Delete.",
			undoPart: "Use a seta Desfazer no alto da folha para recuperar o servidor.",
			database: "Acrescente o Banco pela bancada. É lá que o servidor vai buscar o cardápio.",
			clientWire: "Toque na bolinha de Usuários e depois no Servidor A. No teclado, use L na peça, setas e Enter.",
			choose: "Escolha uma peça com contorno verde para completar o fio. Toque no fundo da folha ou use Esc para cancelar.",
			noTarget: "Nenhuma peça livre aceita esse fio. Cancele e tente outra ligação.",
			selectWire: "Agora selecione o fio para ver como soltar uma ligação.",
			cut: "Use o × no meio do fio para soltar a ligação. As peças ficam na folha.",
			undoWire: "Use Desfazer para restaurar o fio. Essa seta também desfaz mudanças de posição e tamanho.",
			dbWire: "Agora arraste da bolinha do Servidor A até o Banco. Os dois toques também funcionam.",
			run: "O caminho está pronto. Use “Rodar ensaio” para testar o site.",
			watch: "Acompanhe as bolinhas. Cheias, são pedidos. Vazias, são respostas. No fim, confira o laudo.",
			report: "O laudo mostra onde os pedidos se perderam. Volte ao desenho para corrigir o caminho.",
			next: "Site no ar! Na próxima prancha, o movimento triplica. Será que o servidor aguenta?",
			testLoad: "Rode o ensaio com a máquina pequena. Observe o Servidor A quando chegar o pico.",
			peak: "Observe as vagas do Servidor A. Quando a fila também enche, os novos pedidos são recusados.",
			budget: "O site atendeu a meta, mas passou do orçamento. Volte ao desenho e compare os preços das máquinas.",
			smallDb: "O Banco já dá conta no tamanho P. Selecione o Banco e volte para P para sobrar verba pro servidor.",
			bottleneck: "O Servidor A recusou pedidos no pico. Volte ao desenho e procure a marca vermelha na peça.",
			inspect: "Selecione o Servidor A na folha para comparar os tamanhos de máquina.",
			resize: "Escolha M em “Tamanho da máquina”. São 6 vagas em vez de 3, dentro do orçamento.",
			retry: "Rode o ensaio de novo e compare os pedidos atendidos com a meta da prancha.",
			tryDesign: "Você mudou o projeto. Rode o ensaio para conferir a capacidade e o custo.",
			adjust: "Confira o laudo e o orçamento. Ajuste as ligações ou o tamanho das máquinas e teste de novo.",
			done: "Projeto aprovado! Você já sabe montar, testar e corrigir um sistema. As próximas pranchas ficam por sua conta."
		},
		close: "Feche a ficha no × do canto para continuar na folha."
	},
	invite: {
		locked: "Você ainda não desbloqueou esta prancha, mas o link vale como convite.",
		about: "Dá pra jogar só ela agora. As outras continuam abrindo na ordem.",
		play: "Jogar esta agora",
		start: "Começar do início",
		resume: "Continuar de onde parei"
	},
	welcome: {
		hello: "Olá! Seja bem-vindo(a) ao",
		lead: "Um jogo de projeto de sistemas. Cada prancha traz o pedido de um cliente: você monta a arquitetura com peças, roda um ensaio de carga e descobre onde ela quebra.",
		steps: [
			"Leia o pedido do cliente e os requisitos do projeto.",
			"Escolha as peças na lista ou arraste pra folha. Toque na bolinha e depois na outra peça, ou arraste um fio.",
			"Rode o ensaio. Os pedidos percorrem o desenho, e o revisor marca a lápis vermelho onde eles se perderam ou demoraram."
		],
		path: "São onze pranchas em quatro níveis, do tutorial ao sênior, mais casos clássicos de entrevista. Travou? Peça uma dica.",
		saved: "Seu progresso fica salvo neste navegador.",
		signIn: "Entrar com o GitHub é opcional: serve pra ver como os outros resolveram e guardar o progresso na sua conta.",
		source: "O jogo é de graça e tem código aberto.",
		brands: "AWS, Google Cloud e Azure são marcas de suas donas: o jogo não é ligado a nenhuma delas.",
		github: "Ver no GitHub",
		start: "Começar",
		again: "O que é o Drawn to Scale?"
	},
	intro: {
		skip: "Clique ou aperte qualquer tecla pra pular",
		skipTouch: "Toque pra pular"
	},
	online: {
		title: "Soluções",
		open: "Ver as soluções",
		signInLead: "Entre pra ver como os outros resolveram cada prancha e guardar seu progresso na sua conta. Sem entrar, o jogo é o mesmo.",
		github: "Entrar com GitHub",
		sending: "Mandando sua solução pra galeria…",
		saved: "Sua solução entrou na galeria.",
		kept: "A galeria já tem uma solução sua igual ou mais barata.",
		failed: "Não deu pra mandar pra galeria agora. A aprovação continua valendo aqui.",
		tooMany: "Muitos envios em pouco tempo. Espere um minuto e rode de novo.",
		costs: "Quanto custou",
		costsLead: (players, common) => `${count(players, "pessoa resolveu", "pessoas resolveram")} esta prancha. O custo mais comum é ${common}.`,
		share: (percent) => `Sua solução está entre as ${percent}% mais baratas.`,
		costsEmpty: "Ninguém resolveu esta prancha ainda. A primeira solução pode ser a sua.",
		you: "você",
		gallery: "Como resolveram",
		galleryOut: "Entre e resolva esta prancha pra ver como os outros fizeram.",
		galleryLocked: "Resolva esta prancha pra ver como os outros fizeram.",
		galleryEmpty: "Por enquanto, só tem a sua solução.",
		people: (n) => count(n, "pessoa", "pessoas"),
		yours: "a sua",
		signedAs: (name) => `Entrou como ${name}`,
		synced: "Seu progresso fica salvo na sua conta e continua em qualquer aparelho.",
		signOut: "Sair",
		loading: "Carregando as soluções…",
		loadFailed: "Não deu pra carregar as soluções agora.",
		retry: "Tentar de novo",
		drafter: "Desenhista",
		why: "Entre pra salvar o progresso e ver como os outros resolveram."
	},
	index: {
		close: "Fechar",
		tracks: "Trilhas",
		project: "PãoJá",
		interviews: "Entrevistas",
		advanced: "Modo avançado",
		advancedTab: "Avançado",
		advancedAbout: "Monte o sistema com máquinas do catálogo. A nota combina custo e tempo de resposta.",
		advancedLocked: (total, left) => {
			const rule = `Aprove as ${total} pranchas do PãoJá para liberar o avançado.`;
			return left === total ? rule : `${rule} ${left === 1 ? "Falta uma" : `Faltam ${left}`}.`;
		},
		challenges: (n) => `${n} ${n === 1 ? "desafio" : "desafios"}`,
		progress: (n, total, stages) => `${n} de ${total} ${stages ? "etapas " : ""}aprovadas`,
		current: "Atual",
		locked: "Trancada. Ver como liberar",
		lockedUntil: (title) => `Aprove “${title}” primeiro.`,
		approved: "Aprovada",
		pending: "Em aberto",
		search: "Buscar",
		scope: "Busca nas três trilhas",
		placeholder: "Nome ou assunto",
		cancel: "Cancelar",
		examples: "Experimente uma busca",
		results: (n) => `${n} ${n === 1 ? "resultado" : "resultados"}`,
		noResults: "Nenhuma prancha encontrada. Tente outro nome ou assunto.",
		filters: {
			all: "Todas",
			started: "Em andamento",
			new: "Pra começar",
			complete: "Concluídas"
		},
		filter: "Filtrar por progresso",
		previous: "Página anterior",
		next: "Próxima página",
		more: "Mais opções",
		unlock: "Destravar todas as pranchas",
		relock: "Voltar a seguir a ordem"
	}
};
// src/links.ts
/** O endereço do jogo: é o link que vai junto quando alguém compartilha. */
var SITE = "https://www.drawntoscale.dev";
// src/share/cardArt.ts
/**
* A peça que aparece na imagem do resultado: a que aquela prancha ensina. Não entrega a
* resposta (é uma peça só, e o enunciado já fala dela), e varia de uma prancha pra outra,
* em vez de repetir a arte do grupo em todas.
*
* Escrita à mão, porque não sai de conta nenhuma: em "Máquina maior" nenhuma peça é nova
* (o que muda é o tamanho do servidor), e em "O banco cai no meio da entrega" o que importa
* é o banco que cai, que está na folha desde a primeira etapa.
*/
var CARD_ART = {
	"no-ar": "server",
	"maquina-maior": "server",
	"saiu-no-jornal": "lb",
	"pane-as-seis": "lb",
	cardapio: "cache",
	"nota-fiscal": "queue",
	"foto-de-pao": "cdn",
	"banco-tropecou": "replica",
	"robo-na-porta": "limiter",
	"parceiro-travou": "breaker",
	"dia-das-maes": "worker",
	"encurtador-1": "lb",
	"encurtador-2": "cache",
	"encurtador-3": "replica",
	"notificacoes-1": "queue",
	"notificacoes-2": "worker",
	"notificacoes-3": "worker",
	"video-1": "worker",
	"video-2": "cache",
	"video-3": "lb",
	"loja-1": "partner",
	"loja-2": "queue",
	"loja-3": "breaker",
	"feed-1": "replica",
	"feed-2": "queue",
	"feed-3": "db",
	"api-1": "partner",
	"api-2": "limiter",
	"api-3": "breaker",
	laboratorio: "worker",
	embarque: "cache",
	matricula: "server",
	"ultimo-dia": "lb",
	deploy: "lb",
	resultado: "db",
	placar: "cache",
	rastreio: "replica",
	fechamento: "server",
	rotas: "queue"
};
// src/share/models.gen.ts
/**
* A arte de cada peça (o `Model` de ui/art.tsx) já desenhada em SVG, pro servidor montar a
* imagem do resultado sem React. Gerado: `cardArt.test.ts` confere que bate com a arte do
* jogo e diz como gerar de novo quando ela muda. Não edite à mão.
*/
var MODELS_SVG = {
	client: "<ellipse class=\"model__shadow\" cx=\"33.5\" cy=\"54.4\" rx=\"23\" ry=\"5.4\"></ellipse><g class=\"model__body\"><g transform=\"translate(20 44.5) scale(1.04)\"><path class=\"m-body\" d=\"M-6.6 0C-6.6 -5.4 -4.4 -10.6 0 -11.4C4.4 -10.6 6.6 -5.4 6.6 0Z\"></path><circle class=\"m-top\" cx=\"0\" cy=\"-15.4\" r=\"4.7\"></circle></g><g transform=\"translate(44 44.5) scale(1.04)\"><path class=\"m-body\" d=\"M-6.6 0C-6.6 -5.4 -4.4 -10.6 0 -11.4C4.4 -10.6 6.6 -5.4 6.6 0Z\"></path><circle class=\"m-top\" cx=\"0\" cy=\"-15.4\" r=\"4.7\"></circle></g><g transform=\"translate(32 53.5) scale(1.24)\"><path class=\"m-body\" d=\"M-6.6 0C-6.6 -5.4 -4.4 -10.6 0 -11.4C4.4 -10.6 6.6 -5.4 6.6 0Z\"></path><circle class=\"m-top\" cx=\"0\" cy=\"-15.4\" r=\"4.7\"></circle></g></g>",
	cdn: "<ellipse class=\"model__shadow\" cx=\"34\" cy=\"54.8\" rx=\"13\" ry=\"3.6\"></ellipse><g class=\"model__body\"><path class=\"m-body\" d=\"M23 49.5v2.6a9 4.5 0 0 0 18 0v-2.6\"></path><ellipse class=\"m-top\" cx=\"32\" cy=\"49.5\" rx=\"9\" ry=\"4.5\"></ellipse><circle class=\"m-top\" cx=\"32\" cy=\"27\" r=\"17\"></circle><path class=\"m-shade\" d=\"M41.85 13.15A17 17 0 1 1 18.15 36.85A17 17 0 0 0 41.85 13.15z\"></path><ellipse class=\"m-ink\" cx=\"32\" cy=\"27\" rx=\"17\" ry=\"6.2\"></ellipse><ellipse class=\"m-ink\" cx=\"32\" cy=\"27\" rx=\"7.2\" ry=\"17\"></ellipse><circle class=\"m-outline\" cx=\"32\" cy=\"27\" r=\"17\"></circle><circle class=\"m-led\" cx=\"21.5\" cy=\"21.5\" r=\"1.9\"></circle><circle class=\"m-led\" cx=\"40.5\" cy=\"32.5\" r=\"1.9\"></circle></g>",
	limiter: "<ellipse class=\"model__shadow\" cx=\"35\" cy=\"53.4\" rx=\"26\" ry=\"6.4\"></ellipse><g class=\"model__body\"><g><polygon class=\"m-right\" points=\"52.52,25 35.2,35 35.2,50 52.52,40\"></polygon><polygon class=\"m-left\" points=\"12.68,22 35.2,35 35.2,50 12.68,37\"></polygon><polygon class=\"m-top\" points=\"30,12 52.52,25 35.2,35 12.68,22\"></polygon><g transform=\"matrix(0.866 0.5 0 -1 12.68 37)\"><circle class=\"m-ink\" cx=\"9\" cy=\"7.5\" r=\"5.2\"></circle><path class=\"m-ink m-ink--bold\" d=\"M9 7.5L12.4 10.6\"></path><circle class=\"m-fill\" cx=\"9\" cy=\"7.5\" r=\"1.2\"></circle><path class=\"m-ink\" d=\"M17.5 5H22.5M17.5 8.5H22.5\"></path></g><g transform=\"matrix(0.866 -0.5 0 -1 35.2 50)\"><circle class=\"m-led\" cx=\"10\" cy=\"7.5\" r=\"1.6\"></circle></g><g transform=\"matrix(0.866 0.5 -0.866 0.5 30 12)\"><path class=\"m-ink m-ink--bold\" d=\"M3.5 3.5L12 8.6M3.5 16.5L12 11.4M12 10H23M19.6 6.8L23 10L19.6 13.2\"></path></g></g></g>",
	lb: "<ellipse class=\"model__shadow\" cx=\"35\" cy=\"53.6\" rx=\"27\" ry=\"6.6\"></ellipse><g class=\"model__body\"><g><polygon class=\"m-right\" points=\"54.93,30.5 35.01,42 35.01,55 54.93,43.5\"></polygon><polygon class=\"m-left\" points=\"9.03,27 35.01,42 35.01,55 9.03,40\"></polygon><polygon class=\"m-top\" points=\"28.95,15.5 54.93,30.5 35.01,42 9.03,27\"></polygon><g transform=\"matrix(0.866 0.5 0 -1 9.03 40)\"><path class=\"m-fill\" d=\"M3.5 4h4v5h-4zM10 4h4v5h-4zM16.5 4h4v5h-4zM23 4h4v5h-4z\"></path></g><g transform=\"matrix(0.866 0.5 -0.866 0.5 28.95 15.5)\"><path class=\"m-ink m-ink--bold\" d=\"M4 11.5H12M12 11.5L25 4.6M12 11.5H26M12 11.5L25 18.4\"></path></g></g></g>",
	server: "<ellipse class=\"model__shadow\" cx=\"35\" cy=\"53.8\" rx=\"19\" ry=\"5.8\"></ellipse><g class=\"model__body\"><g><polygon class=\"m-right\" points=\"46.72,16.5 32,25 32,55 46.72,46.5\"></polygon><polygon class=\"m-left\" points=\"17.28,16.5 32,25 32,55 17.28,46.5\"></polygon><polygon class=\"m-top\" points=\"32,8 46.72,16.5 32,25 17.28,16.5\"></polygon><g transform=\"matrix(0.866 0.5 0 -1 17.28 46.5)\"><path class=\"m-ink\" d=\"M0 10H17M0 20H17\"></path><path class=\"m-ink\" d=\"M3 5H9.6M3 15H9.6M3 25H9.6\"></path><circle class=\"m-led\" cx=\"13.4\" cy=\"5\" r=\"1.45\"></circle><circle class=\"m-led\" cx=\"13.4\" cy=\"15\" r=\"1.45\"></circle><circle class=\"m-led\" cx=\"13.4\" cy=\"25\" r=\"1.45\"></circle></g><g transform=\"matrix(0.866 -0.5 0 -1 32 55)\"><path class=\"m-ink\" d=\"M4 5H13M4 9H13\"></path></g></g></g>",
	cache: "<ellipse class=\"model__shadow\" cx=\"35\" cy=\"53.4\" rx=\"24\" ry=\"6.6\"></ellipse><g class=\"model__body\"><g><polygon class=\"m-right\" points=\"52.78,37 32,49 32,55 52.78,43\"></polygon><polygon class=\"m-left\" points=\"11.22,37 32,49 32,55 11.22,43\"></polygon><polygon class=\"m-top\" points=\"32,25 52.78,37 32,49 11.22,37\"></polygon><g transform=\"matrix(0.866 0.5 0 -1 11.22 43)\"><path class=\"m-ink\" d=\"M4 1.4V4.6M9.3 1.4V4.6M14.7 1.4V4.6M20 1.4V4.6\"></path></g><g transform=\"matrix(0.866 -0.5 0 -1 32 55)\"><path class=\"m-ink\" d=\"M4 1.4V4.6M9.3 1.4V4.6M14.7 1.4V4.6M20 1.4V4.6\"></path></g></g><g><polygon class=\"m-right\" points=\"45.86,29 32,37 32,45 45.86,37\"></polygon><polygon class=\"m-left\" points=\"18.14,29 32,37 32,45 18.14,37\"></polygon><polygon class=\"m-top\" points=\"32,21 45.86,29 32,37 18.14,29\"></polygon><g transform=\"matrix(0.866 0.5 -0.866 0.5 32 21)\"><path class=\"m-fill\" d=\"M9.6 1.6L4.6 8.6H8.2L6.4 14.4L11.6 7.2H8z\"></path></g></g></g>",
	db: "<ellipse class=\"model__shadow\" cx=\"35\" cy=\"53.6\" rx=\"19.5\" ry=\"6\"></ellipse><g class=\"model__body\"><path class=\"m-body\" d=\"M16 17v30a16 8 0 0 0 32 0V17\"></path><path class=\"m-ink\" d=\"M16 27a16 8 0 0 0 32 0M16 37a16 8 0 0 0 32 0\"></path><ellipse class=\"m-top\" cx=\"32\" cy=\"17\" rx=\"16\" ry=\"8\"></ellipse></g>",
	replica: "<ellipse class=\"model__shadow\" cx=\"33\" cy=\"53.2\" rx=\"23\" ry=\"6\"></ellipse><g class=\"model__body\"><g class=\"m-ghost\"><path d=\"M27 14v22a13 6.5 0 0 0 26 0V14\"></path><ellipse cx=\"40\" cy=\"14\" rx=\"13\" ry=\"6.5\"></ellipse></g><path class=\"m-body\" d=\"M11 26v22a13 6.5 0 0 0 26 0V26\"></path><path class=\"m-ink\" d=\"M11 37a13 6.5 0 0 0 26 0\"></path><ellipse class=\"m-top\" cx=\"24\" cy=\"26\" rx=\"13\" ry=\"6.5\"></ellipse></g>",
	queue: "<ellipse class=\"model__shadow\" cx=\"35\" cy=\"53.4\" rx=\"28\" ry=\"6.4\"></ellipse><g class=\"model__body\"><g><polygon class=\"m-right\" points=\"55.84,42.5 42.85,50 42.85,55 55.84,47.5\"></polygon><polygon class=\"m-left\" points=\"8.21,30 42.85,50 42.85,55 8.21,35\"></polygon><polygon class=\"m-top\" points=\"21.2,22.5 55.84,42.5 42.85,50 8.21,30\"></polygon></g><g><polygon class=\"m-right\" points=\"30.29,21.75 20.77,27.25 20.77,35.25 30.29,29.75\"></polygon><polygon class=\"m-left\" points=\"12.97,22.75 20.77,27.25 20.77,35.25 12.97,30.75\"></polygon><polygon class=\"m-top\" points=\"22.5,17.25 30.29,21.75 20.77,27.25 12.97,22.75\"></polygon><g transform=\"matrix(0.866 0.5 0 -1 12.97 30.75)\"><path class=\"m-ink\" d=\"M1.4 6L4.5 3.6L7.6 6\"></path></g></g><g><polygon class=\"m-right\" points=\"40.69,27.75 31.16,33.25 31.16,41.25 40.69,35.75\"></polygon><polygon class=\"m-left\" points=\"23.37,28.75 31.16,33.25 31.16,41.25 23.37,36.75\"></polygon><polygon class=\"m-top\" points=\"32.89,23.25 40.69,27.75 31.16,33.25 23.37,28.75\"></polygon><g transform=\"matrix(0.866 0.5 0 -1 23.37 36.75)\"><path class=\"m-ink\" d=\"M1.4 6L4.5 3.6L7.6 6\"></path></g></g><g><polygon class=\"m-right\" points=\"51.08,33.75 41.55,39.25 41.55,47.25 51.08,41.75\"></polygon><polygon class=\"m-left\" points=\"33.76,34.75 41.55,39.25 41.55,47.25 33.76,42.75\"></polygon><polygon class=\"m-top\" points=\"43.28,29.25 51.08,33.75 41.55,39.25 33.76,34.75\"></polygon><g transform=\"matrix(0.866 0.5 0 -1 33.76 42.75)\"><path class=\"m-ink\" d=\"M1.4 6L4.5 3.6L7.6 6\"></path></g></g></g>",
	worker: "<ellipse class=\"model__shadow\" cx=\"35\" cy=\"53.8\" rx=\"20\" ry=\"5.8\"></ellipse><g class=\"model__body\"><g><polygon class=\"m-right\" points=\"47.59,26 32,35 32,55 47.59,46\"></polygon><polygon class=\"m-left\" points=\"16.41,26 32,35 32,55 16.41,46\"></polygon><polygon class=\"m-top\" points=\"32,17 47.59,26 32,35 16.41,26\"></polygon><g transform=\"matrix(0.866 0.5 0 -1 16.41 46)\"><circle class=\"m-ink\" cx=\"9\" cy=\"10\" r=\"4.4\"></circle><circle class=\"m-fill\" cx=\"9\" cy=\"10\" r=\"1.5\"></circle><path class=\"m-ink\" d=\"M9 3.4v2.2M9 14.4v2.2M2.4 10h2.2M13.4 10h2.2M4.3 5.3l1.6 1.6M12.1 13.1l1.6 1.6M4.3 14.7l1.6-1.6M12.1 6.9l1.6-1.6\"></path></g><g transform=\"matrix(0.866 -0.5 0 -1 32 55)\"><path class=\"m-ink\" d=\"M4 5H14M4 9H14M4 13H14\"></path></g></g><g><polygon class=\"m-right\" points=\"39.79,19 32,23.5 32,30.5 39.79,26\"></polygon><polygon class=\"m-left\" points=\"24.21,19 32,23.5 32,30.5 24.21,26\"></polygon><polygon class=\"m-top\" points=\"32,14.5 39.79,19 32,23.5 24.21,19\"></polygon><g transform=\"matrix(0.866 0.5 0 -1 24.21 26)\"><path class=\"m-ink\" d=\"M1.4 6L4.5 3.6L7.6 6\"></path></g></g></g>",
	breaker: "<ellipse class=\"model__shadow\" cx=\"35\" cy=\"53.8\" rx=\"17\" ry=\"5.4\"></ellipse><g class=\"model__body\"><g><polygon class=\"m-right\" points=\"44.99,13.5 33.73,20 33.73,50 44.99,43.5\"></polygon><polygon class=\"m-left\" points=\"20.74,12.5 33.73,20 33.73,50 20.74,42.5\"></polygon><polygon class=\"m-top\" points=\"32,6 44.99,13.5 33.73,20 20.74,12.5\"></polygon><g transform=\"matrix(0.866 0.5 0 -1 20.74 42.5)\"><path class=\"m-ink\" d=\"M3.5 6.5H11.5V23.5H3.5Z\"></path><path class=\"m-fill\" d=\"M5.3 14.5H9.7V21.5H5.3Z\"></path><path class=\"m-ink\" d=\"M6 10H9\"></path></g><g transform=\"matrix(0.866 -0.5 0 -1 33.73 50)\"><circle class=\"m-led\" cx=\"6.5\" cy=\"24.5\" r=\"1.5\"></circle></g><g transform=\"matrix(0.866 0.5 -0.866 0.5 32 6)\"><path class=\"m-ink\" d=\"M4 6.5H11\"></path></g></g></g>",
	partner: "<ellipse class=\"model__shadow\" cx=\"34\" cy=\"53.6\" rx=\"23\" ry=\"5\"></ellipse><g class=\"model__body\"><path class=\"m-body\" d=\"M17 46h30a9.5 9.5 0 0 0 1.6-18.9A13 13 0 0 0 23.6 24.6A10.8 10.8 0 0 0 17 46z\"></path><rect class=\"m-top\" x=\"23\" y=\"31.5\" width=\"18\" height=\"11\" rx=\"1.6\"></rect><path class=\"m-fill\" d=\"M23 34.4h18v2.6H23z\"></path><rect class=\"m-ink\" x=\"23\" y=\"31.5\" width=\"18\" height=\"11\" rx=\"1.6\"></rect><path class=\"m-ink\" d=\"M26 39.8h5\"></path></g>"
};
var LOCALES = ["pt", "en"];
/** A maior revisão que o link aceita: ninguém chega perto. */
var MAX_REVISION = 9999;
/** O teto de custo da prancha, se ela tem um. */
var budgetOf = (level) => level.requirements.find((r) => r.type === "budget")?.max;
/** O endereço do resultado, a partir da raiz do site. A fração vai em milésimos e a nota em décimos, pra o link ter só números inteiros. */
function resultPath({ level, locale, cost, success, revision, points }) {
	const query = new URLSearchParams({
		l: locale,
		c: String(Math.round(cost)),
		s: String(Math.round(success * 1e3)),
		v: String(revision)
	});
	if (points !== null) query.set("n", String(Math.round(points * 10)));
	return `/r/${level.id}?${query}`;
}
/** Um número inteiro do link entre `min` e `max`, ou `null` se faltar ou não for isso. */
function whole(query, key, min, max) {
	const text = query.get(key);
	if (text === null || !/^\d{1,7}$/.test(text)) return null;
	const value = Number(text);
	return value >= min && value <= max ? value : null;
}
/** O resultado de um link, ou `null` se ele não descreve um resultado possível. */
function readResult(id, query) {
	const level = SHEETS.find((l) => l.id === id);
	const locale = LOCALES.find((l) => l === query.get("l"));
	if (!level || !locale) return null;
	const cost = whole(query, "c", 0, budgetOf(level) ?? 1e5);
	const success = whole(query, "s", 0, 1e3);
	const revision = whole(query, "v", 1, MAX_REVISION);
	if (cost === null || success === null || revision === null) return null;
	let points = null;
	if (level.kind === "advanced") {
		const tenths = whole(query, "n", 0, 1e3);
		if (tenths === null) return null;
		points = tenths / 10;
	} else if (query.has("n")) return null;
	return {
		level,
		locale,
		cost,
		success: success / 1e3,
		revision,
		points
	};
}
/** A medalha do resultado: a mesma conta do laudo. O modo avançado não tem medalha por custo. */
var medalIn = ({ level, cost, success }) => level.kind === "advanced" ? null : medalOf(level.id, cost, success);
// server/card.ts
/**
* A imagem do resultado compartilhado e a página do link que mostra ela.
*
* - GET /r/<prancha>?l=…&c=…&s=…&v=… (reescrito pra /api/result): a página que o LinkedIn e o
*   WhatsApp leem pra montar o cartão. Quem abre de verdade vai pra prancha, do zero.
* - GET /api/card?id=<prancha>&l=…: a imagem do cartão, 1200×630.
*
* A imagem não mostra o desenho: só a peça que a prancha ensina, o carimbo, a medalha, os
* números e as duas marcas d'água (o endereço do jogo e o nome da prancha).
*/
var MESSAGES = {
	pt,
	en
};
/** As cores da folha (ver src/styles/tokens.css), já resolvidas: o desenhista de SVG não lê variáveis. */
var C = {
	paper: "#eceef6",
	ink: "#272b8c",
	ink2: "#5357a6",
	ok: "#17694b",
	pencil: "#c4261f",
	top: "#fcfcff",
	left: "#dde0f3",
	right: "#b1b6e1",
	accent: "#22a077",
	medal: {
		gold: ["#b8891c", "#f3e3b0"],
		silver: ["#7d8296", "#e4e6ee"],
		bronze: ["#9a5b2e", "#efd3bd"]
	}
};
/** Os estilos da arte das peças (ver src/styles/art.css), com as cores no lugar das variáveis. */
var ART_CSS = `
.model__shadow{fill:${C.ink};fill-opacity:.16}
.m-body{fill:url(#luz);stroke:${C.ink};stroke-width:1.4;stroke-linejoin:round}
.m-top{fill:${C.top}}
ellipse.m-top,circle.m-top,polygon{stroke:${C.ink};stroke-width:1.4;stroke-linejoin:round}
.m-left{fill:${C.left}}
.m-right{fill:${C.right}}
.m-outline{fill:none;stroke:${C.ink};stroke-width:1.4}
.m-shade{fill:${C.right};opacity:.85}
.m-ink{fill:none;stroke:${C.ink};stroke-width:1.15;stroke-linecap:round;stroke-linejoin:round}
.m-ink--bold{stroke-width:1.5}
.m-fill{fill:${C.ink}}
.m-led{fill:${C.accent}}
.m-ghost{fill:none;stroke:${C.ink};stroke-width:1.2;stroke-dasharray:2.6 2.3;opacity:.65}`;
var esc = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** O que a imagem e a página dizem de um resultado, no idioma dele. */
function wordsOf(result) {
	const t = MESSAGES[result.locale];
	const { level } = result;
	const place = level.kind === "case" ? t.notes.stage(level.number, CASES[level.case].length) : level.kind === "advanced" ? t.notes.advanced(level.number, ADVANCED.length) : t.notes.sheet(level.number, LEVELS.length, level.tier);
	const sheet = level.kind === "case" ? t.cases[level.case].title : t.levels[level.id].title;
	const step = level.kind === "case" ? t.levels[level.id].title : null;
	const medal = medalIn(result);
	return {
		t,
		place,
		sheet,
		step,
		medal,
		badge: result.points !== null ? `${t.score.name}: ${t.format.number(result.points)}` : medal ? t.medals.name[medal] : null,
		lines: [t.share.card.served(t.format.rate(result.success)), t.share.card.perMonth(t.format.money(result.cost))]
	};
}
/** A medalha desenhada à mão (ver src/ui/Medal.tsx), no metal dela. */
function medalSvg(medal) {
	const [line, fill] = C.medal[medal];
	return `<g transform="scale(2.2)" fill="none" stroke="${line}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
<path d="M7.4 2.6c1 2.6 2 4.6 3.2 6.6M16.7 2.5c-1 2.7-2 4.7-3.3 6.7"/>
<path d="M12.1 9.3c3.4-.1 5.6 2.4 5.5 5.6-.1 3.3-2.6 5.7-5.7 5.6-3.2-.1-5.5-2.5-5.4-5.7.1-3.1 2.4-5.4 5.6-5.5Z" fill="${fill}"/>
<path d="M12 12.1l.9 1.9 2 .2-1.5 1.3.5 2-1.9-1.1-1.8 1.1.4-2-1.5-1.3 2-.2Z"/>
${[
		medal !== "bronze" ? "M8.3 4.2l1.6-.3" : "",
		medal === "gold" ? "M14.2 3.9l1.6.3" : "",
		"M11.2 2.9h1.7"
	].filter(Boolean).map((d) => `<path d="${d}"/>`).join("")}
</g>`;
}
/** A imagem do cartão, em SVG. As letras são as de server/fonts, pelo nome de família. */
function cardSvg(result) {
	const { t, place, sheet, step, medal, badge, lines } = wordsOf(result);
	const grid = [];
	for (let x = 0; x <= 1200; x += 25) grid.push(`<path d="M${x} 0V630" stroke="${C.ink}" stroke-opacity="${x % 100 ? .06 : .12}"/>`);
	for (let y = 0; y <= 630; y += 25) grid.push(`<path d="M0 ${y}H1200" stroke="${C.ink}" stroke-opacity="${y % 100 ? .06 : .12}"/>`);
	const lift = step ? 0 : 40;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs>
<linearGradient id="luz" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${C.top}"/><stop offset=".42" stop-color="${C.left}"/><stop offset="1" stop-color="${C.right}"/></linearGradient>
<filter id="wear"><feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="3" seed="7" result="noise"/><feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -5 4.2" result="holes"/><feComposite in="SourceGraphic" in2="holes" operator="in"/></filter>
<style>${ART_CSS}</style>
</defs>
<rect width="1200" height="630" fill="${C.paper}"/>
${grid.join("")}
<path d="M40 64V40H64M1136 40H1160V64M1160 566V590H1136M64 590H40V566" fill="none" stroke="${C.ink}" stroke-width="2"/>
<svg x="90" y="105" width="380" height="380" viewBox="0 0 64 64" overflow="visible">${MODELS_SVG[CARD_ART[result.level.id]]}</svg>
<g font-family="Recursive Sans" fill="${C.ink}">
<text x="600" y="118" font-size="24" font-weight="600" fill="${C.ink2}">${esc(place)}</text>
<text x="600" y="176" font-size="${sheet.length > 22 ? 44 : 54}" font-weight="800">${esc(sheet)}</text>
${step ? `<text x="600" y="220" font-size="${step.length > 32 ? 26 : 30}" font-weight="600">${esc(step)}</text>` : ""}
</g>
<g transform="translate(604 ${258 - lift}) rotate(-4 140 50) scale(0.86)" filter="url(#wear)">
<rect x="3" y="3" width="314" height="112" rx="10" fill="none" stroke="${C.ok}" stroke-width="6"/>
<rect x="13" y="13" width="294" height="92" rx="6" fill="none" stroke="${C.ok}" stroke-width="2"/>
<text x="160" y="70" text-anchor="middle" font-family="Recursive Sans" font-weight="900" font-size="44" letter-spacing="2.4" fill="${C.ok}">${esc(t.notes.stampWord(true))}</text>
<text x="160" y="96" text-anchor="middle" font-family="Recursive Sans" font-weight="600" font-size="17" fill="${C.ok}">${esc(t.notes.revision(result.revision))}</text>
</g>
<g transform="translate(600 ${392 - lift})" font-family="Recursive Sans" fill="${C.ink}">
${medal ? medalSvg(medal) : ""}
${badge ? `<text x="${medal ? 66 : 0}" y="38" font-weight="800" font-size="32">${esc(badge)}</text>` : ""}
${lines.map((line, i) => `<text x="0" y="${86 + i * 36}" font-weight="600" font-size="26">${esc(line)}</text>`).join("")}
</g>
<text x="72" y="566" font-family="Recursive Pencil" font-size="28" fill="${C.pencil}">${esc(SITE.replace(/^https:\/\/(www\.)?/, ""))}</text>
<text x="1128" y="566" text-anchor="end" font-family="Recursive Pencil" font-size="22" fill="${C.pencil}">${esc(sheet)}</text>
</svg>`;
}
var FONTS = [
	"recursive-pencil",
	"recursive-sans-600",
	"recursive-sans-800",
	"recursive-sans-900"
].map((name) => join(process.cwd(), "server", "fonts", `${name}.ttf`));
/** A imagem do cartão, em PNG. O desenhista só é carregado aqui: o resto da API não precisa dele. */
async function cardPng(result) {
	const { Resvg } = await import("@resvg/resvg-js");
	return new Resvg(cardSvg(result), { font: {
		fontFiles: FONTS,
		loadSystemFonts: false,
		defaultFontFamily: "Recursive Sans"
	} }).render().asPng();
}
/**
* A página do link: o cartão pros robôs do LinkedIn e do WhatsApp, e a prancha pra quem abre.
* Quem leva pra prancha é o script, que os robôs não rodam. Sem link canônico e sem
* redirecionamento no cabeçalho: com eles, o robô poderia ir pra página da prancha e
* mostrar a imagem de lá.
*/
function resultPage(result) {
	const { t, sheet } = wordsOf(result);
	const image = `${SITE}/api/card?${new URL(resultPath(result), SITE).searchParams}&id=${encodeURIComponent(result.level.id)}`;
	const target = SITE + pathOf(result.level);
	const meta = {
		"og:type": "website",
		"og:site_name": "Drawn to Scale",
		"og:title": t.share.card.title(sheet),
		"og:description": t.share.card.description,
		"og:url": SITE + resultPath(result),
		"og:image": image,
		"og:image:width": "1200",
		"og:image:height": "630",
		"og:locale": result.locale === "pt" ? "pt_BR" : "en_US"
	};
	return `<!doctype html>
<html lang="${result.locale === "pt" ? "pt-BR" : "en"}">
<head>
<meta charset="utf-8">
<title>${esc(t.share.card.title(sheet))}</title>
${Object.entries(meta).map(([key, value]) => `<meta property="${key}" content="${esc(value)}">`).join("\n")}
<meta name="twitter:card" content="summary_large_image">
</head>
<body>
<a href="${esc(target)}">${esc(sheet)}</a>
<script>location.replace(${JSON.stringify(target)})<\/script>
</body>
</html>`;
}
/** Cache longo: o mesmo link dá sempre a mesma imagem. */
var CACHED = "public, max-age=86400, s-maxage=31536000, immutable";
/**
* As duas rotas. `null` se o caminho não é delas. A página chega de dois jeitos: pelo endereço
* do link (/r/feed-3), que é o que a função da Vercel recebe mesmo depois da reescrita, ou
* por /api/result?id=feed-3.
*/
async function card(req, path) {
	const page = path === "/api/result" || path.startsWith("/r/");
	if (path !== "/api/card" && !page) return null;
	if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405 });
	const query = new URL(req.url).searchParams;
	const result = readResult(path.startsWith("/r/") ? decodeURIComponent(path.slice(3)) : query.get("id") ?? "", query);
	if (!result) return page ? Response.redirect(SITE, 302) : new Response("not found", { status: 404 });
	if (page) return new Response(resultPage(result), { headers: {
		"content-type": "text/html; charset=utf-8",
		"cache-control": CACHED
	} });
	return new Response(await cardPng(result), { headers: {
		"content-type": "image/png",
		"cache-control": CACHED
	} });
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
	const pool = db$2();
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
* - GET /api/card e /api/result: a imagem e a página do resultado compartilhado (server/card.ts).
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
		const shared = await card(req, path);
		if (shared) return shared;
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
	const pool = db$2();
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
	const pool = db$2();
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
	const pool = db$2();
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
	const pool = db$2();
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
	return json({ data: (await db$2().query("select data from saves where user_id = $1", [userId])).rows[0]?.data ?? null });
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
	await db$2().query(`insert into saves (user_id, data, updated_at) values ($1, $2, now())
     on conflict (user_id) do update set data = excluded.data, updated_at = now()`, [userId, JSON.stringify(data)]);
	return json({ ok: true });
}
export { handle };
