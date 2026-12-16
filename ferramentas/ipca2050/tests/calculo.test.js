// Testes do cálculo. Rodar na pasta ferramentas/ipca2050:  node --test
// Todos os valores são FICTÍCIOS. Os esperados vieram de uma implementação
// independente em Python, não deste módulo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    diasEntre, mediaGeometrica, taxaMediaPonderada, aliquotaIR,
    calcularLote, aportesFuturos, datasDoGrafico, simular, aporteParaMeta,
    simularFii, fiiPorAno, primeiraData, deflator, mediasMensais, tickerCotacao, carteiraAcoes,
    analiseRebalanceamento, sugerirRebalanceamento, passosRebalanceamento, caixaRebalanceamento, comprasComAporte,
    resultadoPorAcao, apuracaoMensal, resumoAnual, anosDeclaracao, ultimoDiaUtil,
    fiisPorTicker, precoMedioFii, somarFiis, resumoPeriodo,
    carteiraBitcoin, estrategiaBitcoin, apuracaoBitcoin, resumoAnualBitcoin, anosBitcoin, vendasBitcoinNoMes,
    rendimentoPorCotaFii, proventosFiiNoAno, simularVendaAcao,
} from '../calculo.js';

const TABELA_IR = [
    { ateDias: 180, aliquota: 0.225 },
    { ateDias: 360, aliquota: 0.20 },
    { ateDias: 720, aliquota: 0.175 },
    { ateDias: null, aliquota: 0.15 },
];

function perto(atual, esperado, tolerancia = 1e-6) {
    assert.ok(Math.abs(atual - esperado) <= tolerancia, `${atual} != ${esperado}`);
}

test('dias corridos entre datas', () => {
    assert.equal(diasEntre('2030-01-01', '2034-01-01'), 1461);
    assert.equal(diasEntre('2030-01-01', '2030-01-01'), 0);
    assert.equal(diasEntre('2030-03-01', '2030-02-28'), -1);
});

test('faixas de IR nos limites', () => {
    assert.equal(aliquotaIR(180, TABELA_IR), 0.225);
    assert.equal(aliquotaIR(181, TABELA_IR), 0.20);
    assert.equal(aliquotaIR(360, TABELA_IR), 0.20);
    assert.equal(aliquotaIR(361, TABELA_IR), 0.175);
    assert.equal(aliquotaIR(720, TABELA_IR), 0.175);
    assert.equal(aliquotaIR(721, TABELA_IR), 0.15);
});

test('média geométrica', () => {
    perto(mediaGeometrica([0.10, 0]), Math.sqrt(1.1) - 1, 1e-12);
    perto(mediaGeometrica([0.05, 0.05, 0.05]), 0.05, 1e-12);
});

test('taxa média ponderada pelo valor', () => {
    perto(taxaMediaPonderada([{ valor: 1000, taxa: 0.06 }, { valor: 3000, taxa: 0.07 }]), 0.0675, 1e-12);
    assert.equal(taxaMediaPonderada([]), null);
});

test('lote longo (4 anos exatos, IR 15%)', () => {
    const r = calcularLote({ data: '2030-01-01', valor: 1000, taxa: 0.06 }, '2034-01-01',
        { inflacao: 0.04, custodiaAnual: 0.002, tabelaIR: TABELA_IR });
    perto(r.anos, 4, 1e-12);
    perto(r.bruto, 1476.9194784587778);
    perto(r.custodia, 11.779956997979792);
    perto(r.ir, 69.77092821911971);
    perto(r.liquido, 1395.3685932416784);
});

test('lote curto (180 dias, IR 22,5%)', () => {
    const r = calcularLote({ data: '2030-01-01', valor: 500, taxa: 0.07 }, '2030-06-30',
        { inflacao: 0.05, custodiaAnual: 0.002, tabelaIR: TABELA_IR });
    perto(r.bruto, 529.5330622628186);
    perto(r.custodia, 0.5221866822217278);
    perto(r.ir, 6.527447005634307);
    perto(r.liquido, 522.4834285749627);
});

test('lote no dia do resgate vale o investido; lote futuro vale zero', () => {
    const p = { inflacao: 0.05, custodiaAnual: 0.002, tabelaIR: TABELA_IR };
    assert.equal(calcularLote({ data: '2030-01-01', valor: 500, taxa: 0.07 }, '2030-01-01', p).liquido, 500);
    assert.equal(calcularLote({ data: '2030-01-02', valor: 500, taxa: 0.07 }, '2030-01-01', p).liquido, 0);
});

test('aportes futuros: do mês seguinte até julho/2050, dia 15', () => {
    const lista = aportesFuturos({ hoje: '2026-11-09', dia: 15, ultimoMes: '2050-07', valor: 100, taxa: 0.06 });
    assert.equal(lista[0].data, '2026-12-15');
    assert.equal(lista.at(-1).data, '2050-07-15');
    assert.equal(lista.length, 1 + 23 * 12 + 7);
    // virada de ano
    assert.equal(aportesFuturos({ hoje: '2026-12-20', dia: 15, ultimoMes: '2027-02', valor: 1, taxa: 0 })[0].data, '2027-01-15');
});

test('datas do gráfico começam hoje e terminam no vencimento', () => {
    const d = datasDoGrafico('2029-11-09', '2030-08-15', 15);
    assert.equal(d[0], '2029-11-09');
    assert.equal(d[1], '2029-12-15');
    assert.equal(d.at(-1), '2030-08-15');
    assert.equal(d.length, 1 + 9);
});

const CONFIG_FICTICIO = {
    vencimento: '2030-08-15',
    ipcaAnual: [{ ano: 1, taxa: 0.10 }, { ano: 2, taxa: 0 }],
    custodiaAnual: 0.002,
    aliquotasIR: TABELA_IR,
    diaAporteFuturo: 15,
    ultimoMesAporteFuturo: '2030-07',
};

test('simulação completa com dados fictícios', () => {
    const r = simular({
        hoje: '2029-11-09',
        config: CONFIG_FICTICIO,
        aporteMensal: 700,
        aportes: [
            { data: '2029-11-09', valor: 1000, taxa: 0.06 },
            { data: '2029-11-09', valor: 3000, taxa: 0.07 },
        ],
    });
    perto(r.inflacao, 0.04880884817015163, 1e-12);
    perto(r.taxaMedia, 0.0675, 1e-12);
    assert.equal(r.totalAportado, 4000);
    assert.equal(r.numeroAportes, 2);
    assert.equal(r.numeroAportesFuturos, 8);
    perto(r.existentes.bruto, 4360.512779466507);
    perto(r.existentes.liquido, 4283.079647426632);
    perto(r.existentes.real, 4129.9713093120245);
    perto(r.comAportes.bruto, 10204.025707229834);
    perto(r.comAportes.liquido, 10071.863935285563);
    perto(r.comAportes.real, 9711.822452103119);
    // o último ponto do gráfico é o próprio vencimento
    perto(r.serie.at(-1).comAportesLiquido, r.comAportes.liquido, 1e-9);
    perto(r.serie.at(-1).existentesBruto, r.existentes.bruto, 1e-9);
});

test('valor real fica em R$ da data do primeiro aporte, mesmo anos depois', () => {
    const r = simular({
        hoje: '2030-02-01', // depois do primeiro aporte
        config: CONFIG_FICTICIO,
        aporteMensal: 700,
        aportes: [
            { data: '2030-01-20', valor: 3000, taxa: 0.07 }, // fora de ordem de propósito
            { data: '2029-11-09', valor: 1000, taxa: 0.06 },
        ],
    });
    assert.equal(r.dataBaseReal, '2029-11-09');
    assert.equal(r.numeroAportesFuturos, 5);
    perto(r.existentes.liquido, 4225.273080755658);
    perto(r.existentes.real, 4074.2311686904527);
    perto(r.comAportes.liquido, 7802.232576850858);
    perto(r.comAportes.real, 7523.324183414136);
});

test('sem aportes: cenário com aportes mensais fica vazio', () => {
    const r = simular({ hoje: '2029-11-09', config: CONFIG_FICTICIO, aporteMensal: 700, aportes: [] });
    assert.equal(r.taxaMedia, null);
    assert.equal(r.comAportes, null);
    assert.equal(r.existentes.liquido, 0);
    assert.equal(r.serie[0].comAportesLiquido, null);
});

test('aporte mensal para a meta: valor real é linear no aporte e o resultado bate a meta', () => {
    const base = {
        hoje: '2029-11-09',
        config: CONFIG_FICTICIO,
        aportes: [
            { data: '2029-11-09', valor: 1000, taxa: 0.06 },
            { data: '2029-11-09', valor: 3000, taxa: 0.07 },
        ],
    };
    const r = simular({ ...base, aporteMensal: 700 });
    // linearidade: existentes + 700 × (real por R$ 1/mês) = cenário com aportes
    perto(r.existentes.real + 700 * r.realPorRealMensal, r.comAportes.real, 1e-9);

    const meta = 9000; // fictícia
    const aporte = aporteParaMeta(r, meta);
    assert.ok(simular({ ...base, aporteMensal: aporte }).comAportes.real >= meta);
    assert.ok(simular({ ...base, aporteMensal: aporte - 0.01 }).comAportes.real < meta);
    // não depende do aporte mensal que está na tela
    assert.equal(aporteParaMeta(simular({ ...base, aporteMensal: 50 }), meta), aporte);

    // existentes já passam da meta
    assert.equal(aporteParaMeta(r, 1000), 0);
    // sem aportes não há taxa média para projetar
    assert.equal(aporteParaMeta(simular({ ...base, aportes: [], aporteMensal: 700 }), meta), null);
});

// FII: cota a R$ 10 pagando R$ 0,10 = 1% ao mês, para dar para conferir à mão.

test('FII mês a mês: cotas inteiras, troco guardado para o mês seguinte', () => {
    const r = simularFii({
        aportes: [{ data: '2030-01-05', cotas: 60, preco: 9 }, { data: '2030-01-10', cotas: 40, preco: 10 }],
        hoje: '2030-01-10', dataFinal: '2030-04-20', inflacao: 0, rendimentoPorCota: 0.10, aporteMensal: 25, dia: 15,
        dataBaseReal: '2030-01-05',
    });
    assert.equal(r.preco, 10); // preço do último aporte
    assert.equal(r.cotasHoje, 100);
    assert.equal(r.investido, 940);
    assert.equal(r.patrimonioHoje, 1000);
    // conta à mão (cota a R$ 10, aporte de R$ 25):
    // fev: rende 10,00 -> só ele compra 1; 10 + 25 = 35 compra 3, sobra 5   (103 cotas)
    // mar: rende 10,30 -> 5 + 10,30 compra 1; 15,30 + 25 compra 4, sobra 0,30 (107)
    // abr: rende 10,70 -> 0,30 + 10,70 = 11 compra 1; 36 compra 3, sobra 6   (110)
    assert.deepEqual(r.meses.map(m => m.data), ['2030-02-15', '2030-03-15', '2030-04-15']);
    assert.deepEqual(r.meses.map(m => m.cotasDoRendimento), [1, 1, 1]);
    assert.deepEqual(r.meses.map(m => m.cotasCompradas), [3, 4, 3]);
    assert.deepEqual(r.meses.map(m => m.cotas), [103, 107, 110]);
    perto(r.meses[0].rendimento, 10, 1e-9);
    perto(r.meses[1].rendimento, 10.3, 1e-9);
    perto(r.meses[2].rendimento, 10.7, 1e-9);
    perto(r.meses[1].sobra, 0.3, 1e-9);
    perto(r.sobra, 6, 1e-9);
    perto(r.patrimonio, 1106, 1e-9);
    perto(r.meses[2].patrimonio, 1106, 1e-9);
    perto(r.rendimentos, 31, 1e-9);
    assert.equal(r.numeroAportesFuturos, 3);
    assert.equal(r.aportadoFuturo, 75);
    perto(r.taxaMensal, 0.01, 1e-12);
    perto(r.ganhoRealEquivalente, Math.pow(1.01, 12) - 1, 1e-12);
    // renda no fim é sobre as cotas (não sobre o troco); inflação 0 -> real = nominal
    perto(r.rendaMensal, 11, 1e-9);
    perto(r.rendaGastavel, 11, 1e-9);
    perto(r.real, 1106, 1e-9);
});

test('FII: rendimento abaixo do preço da cota vai juntando até comprar', () => {
    const r = simularFii({
        aportes: [{ data: '2030-01-15', cotas: 30, preco: 10 }],
        hoje: '2030-01-15', dataFinal: '2030-05-15', inflacao: 0, rendimentoPorCota: 0.10, aporteMensal: 0, dia: 15,
    });
    // rende 3,00 por mês: compra a 1ª cota no 4º mês (3+3+3+3 = 12), sobra 2
    assert.deepEqual(r.meses.map(m => m.cotasDoRendimento), [0, 0, 0, 1]);
    assert.deepEqual(r.meses.map(m => m.cotasCompradas), [0, 0, 0, 1]);
    perto(r.sobra, 2, 1e-9);
    assert.equal(r.numeroAportesFuturos, 0);
});

test('FII: ganho real equivalente, renda gastável, valor real e agrupamento por ano', () => {
    const r = simularFii({
        aportes: [{ data: '2030-11-15', cotas: 1000, preco: 10 }],
        hoje: '2030-11-15', dataFinal: '2032-02-15', inflacao: 0.05, rendimentoPorCota: 0.09, aporteMensal: 100, dia: 15,
    });
    perto(r.taxaMensal, 0.009, 1e-15);
    perto(r.ganhoRealEquivalente, Math.pow(1.009, 12) / 1.05 - 1, 1e-12);
    perto(r.meses[0].rendimento, 90, 1e-9); // 1000 cotas × R$ 0,09
    perto(r.real, r.patrimonio / Math.pow(1.05, diasEntre('2030-11-15', '2032-02-15') / 365.25), 1e-9);
    perto(r.rendaMensal, r.cotasFinal * 0.09, 1e-9);
    perto(r.rendaGastavel, r.cotasFinal * 10 * (1.009 / Math.pow(1.05, 1 / 12) - 1), 1e-9);

    const anos = fiiPorAno(r.meses);
    assert.deepEqual(anos.map(a => a.ano), ['2030', '2031', '2032']);
    assert.deepEqual(anos.map(a => a.meses.length), [1, 12, 2]);
    perto(anos[1].rendimento, r.meses.slice(1, 13).reduce((s, m) => s + m.rendimento, 0), 1e-9);
    assert.equal(anos[1].aporte, 1200);
    assert.equal(anos[1].cotasCompradas, r.meses.slice(1, 13).reduce((s, m) => s + m.cotasCompradas, 0));
    assert.equal(anos[2].cotas, r.cotasFinal);
    perto(anos[2].patrimonio, r.patrimonio, 1e-9);
});

test('FII: rendimento abaixo da inflação não tem renda gastável', () => {
    const r = simularFii({
        aportes: [{ data: '2030-01-15', cotas: 100, preco: 10 }],
        hoje: '2030-01-15', dataFinal: '2031-01-15', inflacao: 0.10, rendimentoPorCota: 0.05, aporteMensal: 0, dia: 15,
    });
    assert.ok(r.ganhoRealEquivalente < 0);
    assert.equal(r.rendaGastavel, 0);
    assert.ok(r.rendaMensal > 0);
});

test('FII: data final hoje não projeta nada; sem aportes devolve null', () => {
    const base = { hoje: '2030-01-15', inflacao: 0.05, rendimentoPorCota: 0.10, aporteMensal: 500, dia: 15 };
    const r = simularFii({ ...base, aportes: [{ data: '2030-01-15', cotas: 3, preco: 10 }], dataFinal: '2030-01-15' });
    assert.equal(r.patrimonio, 30);
    assert.equal(r.meses.length, 0);
    assert.equal(r.numeroAportesFuturos, 0);
    assert.equal(simularFii({ ...base, aportes: [], dataFinal: '2031-01-15' }), null);
});

test('panorama: base real comum e valor do IPCA numa data alvo', () => {
    assert.equal(primeiraData([{ data: '2030-05-01' }], [{ data: '2030-02-01' }, { data: '2031-01-01' }]), '2030-02-01');
    assert.equal(primeiraData([], []), null);
    perto(deflator(0.05, '2030-01-01', '2034-01-01'), Math.pow(1.05, 4), 1e-12);
    assert.equal(deflator(0.05, '2030-01-01', '2029-01-01'), 1);

    const base = {
        hoje: '2029-11-09', config: CONFIG_FICTICIO, aporteMensal: 700,
        aportes: [{ data: '2029-11-09', valor: 1000, taxa: 0.06 }, { data: '2029-11-09', valor: 3000, taxa: 0.07 }],
    };
    // base dada mais antiga deixa o real menor, na proporção da inflação do intervalo
    const r0 = simular(base);
    const r1 = simular({ ...base, dataBaseReal: '2028-11-09' });
    perto(r1.existentes.real, r0.existentes.real / deflator(r0.inflacao, '2028-11-09', '2029-11-09'), 1e-9);
    // na data do vencimento, naData = cenário com aportes; datas além dele ficam no vencimento
    perto(simular({ ...base, dataAlvo: CONFIG_FICTICIO.vencimento }).naData.liquido, r0.comAportes.liquido, 1e-9);
    perto(simular({ ...base, dataAlvo: '2099-01-01' }).naData.liquido, r0.comAportes.liquido, 1e-9);
    // no próprio dia dos aportes, vale o investido
    perto(simular({ ...base, dataAlvo: '2029-11-09' }).naData.liquido, 4000, 1e-9);
});

test('FII: compra com rendimento conta nas cotas, não no investido', () => {
    const r = simularFii({
        aportes: [
            { data: '2030-01-10', cotas: 10, preco: 10 },
            { data: '2030-02-10', cotas: 1, preco: 10.5, origem: 'rendimento' },
        ],
        hoje: '2030-02-10', dataFinal: '2030-02-10', inflacao: 0, rendimentoPorCota: 0.1, aporteMensal: 0, dia: 15,
    });
    assert.equal(r.cotasHoje, 11);
    assert.equal(r.investido, 100);
    assert.equal(r.reinvestido, 10.5);
    assert.equal(r.preco, 10.5); // preço da compra mais recente, qualquer origem
    assert.equal(r.patrimonioHoje, 115.5);
});

test('médias mensais de aporte: desde o primeiro aporte e último ano', () => {
    // jan R$ 1.000, fev nada, mar R$ 500 (FII 50 × 10), olhando em março
    const curto = mediasMensais({
        aportes: [{ data: '2030-01-05', valor: 1000, taxa: 0.07 }],
        aportesFii: [{ data: '2030-03-20', cotas: 50, preco: 10 }],
        hoje: '2030-03-25',
    });
    perto(curto.real, 500);
    perto(curto.ultimoAno, 500); // menos de 12 meses: igual à média desde o início
    assert.equal(curto.meses, 3);

    // 14 meses (jan/2030 a fev/2031): só fev/2030..fev/2031 entram no último ano
    const longo = mediasMensais({
        aportes: [
            { data: '2030-01-10', valor: 1400, taxa: 0.07 },
            { data: '2031-02-10', valor: 1200, taxa: 0.07 },
        ],
        aportesFii: [{ data: '2030-06-10', cotas: 1, preco: 999, origem: 'rendimento' }], // não conta
        hoje: '2031-02-28',
    });
    perto(longo.real, 2600 / 14);
    perto(longo.ultimoAno, 1200 / 12);

    assert.equal(mediasMensais({ aportes: [], aportesFii: [], hoje: '2030-01-01' }), null);

    // ações: compra soma, venda desconta, compra com dividendos não conta
    const comAcoes = mediasMensais({
        aportes: [{ data: '2030-01-05', valor: 1000, taxa: 0.07 }],
        aportesAcoes: [
            { data: '2030-02-10', ticker: 'AAAA3', quantidade: 10, valor: 900 },
            { data: '2030-02-20', ticker: 'AAAA3', quantidade: 1, valor: 95, origem: 'rendimento' },
            { data: '2030-03-10', ticker: 'AAAA3', quantidade: 2, valor: 300, operacao: 'venda' },
        ],
        hoje: '2030-03-25',
    });
    perto(comAcoes.real, (1000 + 900 - 300) / 3);
    assert.equal(comAcoes.meses, 3);

    // bitcoin: compra soma, venda desconta
    const comBitcoin = mediasMensais({
        aportes: [{ data: '2030-01-05', valor: 1000, taxa: 0.07 }],
        aportesBitcoin: [
            { data: '2030-02-10', quantidade: 0.01, valor: 600 },
            { data: '2030-03-10', quantidade: 0.002, valor: 150, operacao: 'venda' },
        ],
        hoje: '2030-03-25',
    });
    perto(comBitcoin.real, (1000 + 600 - 150) / 3);
});

test('ações: ticker fracionário consulta a cotação sem o F', () => {
    assert.equal(tickerCotacao('ABCD4F'), 'ABCD4');
    assert.equal(tickerCotacao('ABCD11F'), 'ABCD11');
    assert.equal(tickerCotacao('ABCD4'), 'ABCD4');
    assert.equal(tickerCotacao('AB1C3F'), 'AB1C3'); // número no meio do código
});

test('ações: carteira agrupa por ticker, com preço médio, lucro e parte do total atual', () => {
    const aportes = [
        { ticker: 'AAAA4F', quantidade: 10, valor: 100 },
        { ticker: 'BBBB3', quantidade: 5, valor: 50 },
        { ticker: 'AAAA4F', quantidade: 10, valor: 140 }, // segunda compra: preço médio 12
    ];
    const c = carteiraAcoes(aportes, { AAAA4: 13, BBBB3: 8 });
    const a = c.posicoes.find(p => p.ticker === 'AAAA4F');
    assert.equal(a.quantidade, 20);
    perto(a.precoMedio, 12);
    perto(a.atual, 260);
    perto(a.lucro, 20);
    perto(a.lucroPct, 20 / 240);
    const b = c.posicoes.find(p => p.ticker === 'BBBB3');
    perto(b.lucro, -10);
    perto(c.investido, 290);
    perto(c.atual, 300);
    perto(c.lucro, 10);
    perto(a.parte + b.parte, 1);
    perto(a.parte, 260 / 300);

    // sem a cotação de uma ação: ela fica sem atual e o total atual não é somado
    const parcial = carteiraAcoes(aportes, { AAAA4: 13 });
    assert.equal(parcial.atual, null);
    assert.equal(parcial.posicoes.find(p => p.ticker === 'BBBB3').atual, null);
    assert.equal(parcial.posicoes.find(p => p.ticker === 'AAAA4F').parte, null);
    perto(parcial.investido, 290);
});

test('rebalanceador: gatilho pela diferença entre o maior e o menor peso', () => {
    const r = analiseRebalanceamento([{ p: 10, q: 10 }, { p: 10, q: 5 }, { p: 10, q: 5 }], 8);
    perto(r.total, 200);
    perto(r.pesos[0], 50);
    perto(r.spread, 25);
    assert.equal(r.disparou, true);
    assert.equal(analiseRebalanceamento([{ p: 10, q: 10 }, { p: 10.7, q: 10 }], 8).disparou, false);
    assert.equal(analiseRebalanceamento([{ p: 10, q: 0 }, { p: 10, q: 0 }], 8).disparou, false);
    // gatilho com casa decimal (4,5 pontos)
    assert.equal(analiseRebalanceamento([{ p: 52.25, q: 1 }, { p: 47.75, q: 1 }], 4.5).disparou, true);
    assert.equal(analiseRebalanceamento([{ p: 52.2, q: 1 }, { p: 47.8, q: 1 }], 4.5).disparou, false);
});

test('rebalanceador: vende o excesso e compra a de menor peso com o caixa', () => {
    // calculado à mão: A vai a 7 (round(1/3 × 200 ÷ 10)), caixa 30 compra B, C, B
    const itens = [{ p: 10, q: 10 }, { p: 10, q: 5 }, { p: 10, q: 5 }];
    const alvo = sugerirRebalanceamento(itens, 1 / 3);
    assert.deepEqual(alvo, [7, 7, 6]);
    assert.deepEqual(passosRebalanceamento(alvo, [10, 5, 5]), [
        { i: 0, tipo: 'vender', quantidade: 3 },
        { i: 1, tipo: 'comprar', quantidade: 2 },
        { i: 2, tipo: 'comprar', quantidade: 1 },
    ]);
    const caixa = caixaRebalanceamento(itens, alvo);
    perto(caixa.vendas, 30);
    perto(caixa.sobra, 0);
});

test('rebalanceador: sem venda inteira possível, vende 1 da maior', () => {
    // A pesa 58,8%, mas round(0,5 × 170 ÷ 100) = 1 = o que já tem: vende 1 de A
    const itens = [{ p: 100, q: 1 }, { p: 1, q: 70 }];
    assert.deepEqual(sugerirRebalanceamento(itens, 0.5), [0, 170]);
});

test('aporte: compra a de menor peso que cabe, uma por vez, até não caber nenhuma', () => {
    // valores na carteira 100, 50, 50 (preços 10, 10, 25) e aporte de R$ 60; o critério é o menor valor
    const itens = [{ p: 10, q: 10 }, { p: 10, q: 5 }, { p: 25, q: 2 }];
    // passo a passo à mão: B(50)→60 [50 sobra]; C(50)→75 [25]; B(60)→70 [15]; B(70)→80 [5]; nada cabe
    const r = comprasComAporte(itens, 60);
    assert.deepEqual(r.q, [10, 8, 3]);
    perto(r.usado, 55);
    perto(r.sobra, 5);
    // aporte vazio, zero ou negativo: não compra nada
    assert.deepEqual(comprasComAporte(itens, 0).q, [10, 5, 2]);
    assert.deepEqual(comprasComAporte(itens, -5).q, [10, 5, 2]);
    perto(comprasComAporte(itens, 0).sobra, 0);
});

test('ações: venda tira custo pelo preço médio; líquido do bolso e lucro realizado', () => {
    // exemplo da conversa: 10 a R$ 10, 10 a R$ 14 (preço médio 12), vende 5 a R$ 15
    const aportes = [
        { data: '2031-01-10', ticker: 'AAAA4F', quantidade: 10, valor: 100 },
        { data: '2031-02-10', ticker: 'AAAA4F', quantidade: 10, valor: 140 },
        { data: '2031-03-10', ticker: 'AAAA4F', quantidade: 5, valor: 75, operacao: 'venda' },
    ];
    const c = carteiraAcoes(aportes, { AAAA4: 16 });
    const a = c.posicoes[0];
    assert.equal(a.quantidade, 15);
    perto(a.precoMedio, 12);
    perto(c.investido, 180);
    perto(c.liquido, 165);
    perto(c.lucroRealizado, 15);
    perto(c.atual, 240);
    perto(c.lucro, 60); // não realizado: 240 − 180

    // ordem por data, mesmo vindo embaralhado; venda com prejuízo
    const prejuizo = carteiraAcoes([aportes[1], { ...aportes[2], valor: 40 }, aportes[0]]);
    perto(prejuizo.lucroRealizado, -20);
    perto(prejuizo.liquido, 200);
    perto(prejuizo.investido, 180);

    // compra com dividendos: entra no custo e na quantidade, não no bolso; venda total sai da lista
    const c2 = carteiraAcoes([
        { data: '2031-01-10', ticker: 'BBBB3', quantidade: 2, valor: 20 },
        { data: '2031-01-20', ticker: 'BBBB3', quantidade: 1, valor: 11, origem: 'rendimento' },
        { data: '2031-01-10', ticker: 'CCCC3', quantidade: 3, valor: 30 },
        { data: '2031-02-10', ticker: 'CCCC3', quantidade: 3, valor: 36, operacao: 'venda' },
    ]);
    assert.deepEqual(c2.posicoes.map(p => p.ticker), ['BBBB3']);
    perto(c2.investido, 31);
    perto(c2.liquido, 20 + 30 - 36);
    perto(c2.lucroRealizado, 6);
});

// ------------------------------------------------------------------ IR das ações
// Carteira fictícia; esperados calculados à mão (custo médio, regra da Receita).
const OPERACOES_IR = [
    { data: '2031-01-05', ticker: 'AAAA4F', quantidade: 100, valor: 1000 },
    { data: '2031-01-06', ticker: 'BBBB3', quantidade: 50, valor: 500 },
    { data: '2031-01-07', ticker: 'CCCC3', quantidade: 2000, valor: 20000 },
    { data: '2031-02-10', ticker: 'AAAA4F', quantidade: 20, valor: 160, operacao: 'venda' },   // custo 200: prejuízo 40
    { data: '2031-03-15', ticker: 'AAAA4F', quantidade: 30, valor: 450, operacao: 'venda' },   // custo 300: lucro 150, isento
    { data: '2031-04-20', ticker: 'CCCC3', quantidade: 1500, valor: 21000, operacao: 'venda' }, // custo 15000: lucro 6000, tributável
    { data: '2031-06-01', ticker: 'DDDD3', quantidade: 2100, valor: 21000 },
    { data: '2031-06-20', ticker: 'DDDD3', quantidade: 2100, valor: 21040, operacao: 'venda' }, // lucro 40: imposto 6, abaixo de R$ 10
    { data: '2031-07-10', ticker: 'CCCC3', quantidade: 500, valor: 5000, operacao: 'venda' },   // lucro 0
    { data: '2031-08-01', ticker: 'EEEE3', quantidade: 2100, valor: 21000 },
    { data: '2031-08-15', ticker: 'EEEE3', quantidade: 2100, valor: 21030, operacao: 'venda' }, // lucro 30: 4,50 + 6 pendentes
];
const PROVENTOS_IR = [
    { data: '2031-03-01', ticker: 'AAAA4F', provento: 'dividendo', valor: 12.34 },
    { data: '2031-05-01', ticker: 'AAAA4F', provento: 'jcp', valor: 8.5 },
    { data: '2031-06-01', ticker: 'BBBB3', provento: 'dividendo', valor: 5 },
    { data: '2032-01-10', ticker: 'BBBB3', provento: 'dividendo', valor: 3 },
];

test('ações: resultado por ação soma vendas, proventos e o latente; vendidas por inteiro entram', () => {
    const r = resultadoPorAcao(OPERACOES_IR, PROVENTOS_IR, { AAAA4: 12, BBBB3: 9 });
    const de = t => r.linhas.find(l => l.ticker === t);
    perto(de('AAAA4F').lucroVendas, 110);
    perto(de('AAAA4F').proventos, 20.84);
    perto(de('AAAA4F').resultado, 110 + 20.84 + (50 * 12 - 500));
    perto(de('BBBB3').resultado, 8 + (450 - 500));
    perto(de('AAAA4F').valorizacao, 50 * 12 - 500);
    assert.equal(de('CCCC3').valorizacao, 0); // vendida por inteiro
    assert.equal(de('CCCC3').quantidade, 0);
    perto(de('CCCC3').resultado, 6000);
    perto(r.lucroVendas, 6180);
    perto(r.proventos, 28.84);
    assert.deepEqual(r.linhas.map(l => l.ticker), ['AAAA4F', 'BBBB3', 'CCCC3', 'DDDD3', 'EEEE3']);

    // sem a cotação de uma ação ainda na carteira: o resultado dela fica sem valor
    const sem = resultadoPorAcao(OPERACOES_IR, PROVENTOS_IR, { AAAA4: 12 });
    assert.equal(sem.linhas.find(l => l.ticker === 'BBBB3').resultado, null);
    assert.equal(sem.linhas.find(l => l.ticker === 'BBBB3').valorizacao, null);
    perto(sem.linhas.find(l => l.ticker === 'CCCC3').resultado, 6000);
});

test('ações: apuração mensal com isenção, prejuízo guardado e DARF mínimo', () => {
    const m = apuracaoMensal(OPERACOES_IR);
    assert.deepEqual(m.map(x => x.mes), ['2031-02', '2031-03', '2031-04', '2031-06', '2031-07', '2031-08']);
    const [fev, mar, abr, jun, jul, ago] = m;
    assert.deepEqual([fev.lucro, fev.isento, fev.darf, fev.prejuizoAcumulado], [-40, true, 0, 40]);
    // lucro isento não consome o prejuízo guardado
    assert.deepEqual([mar.lucro, mar.isento, mar.imposto, mar.prejuizoAcumulado], [150, true, 0, 40]);
    assert.deepEqual([abr.vendas, abr.isento, abr.compensado, abr.imposto, abr.darf, abr.prazo, abr.prejuizoAcumulado],
        [21000, false, 40, 894, 894, '2031-05-30', 0]);
    assert.deepEqual([jun.imposto, jun.darf, jun.pendente, jun.prazo], [6, 0, 6, null]);
    assert.deepEqual([jul.lucro, jul.isento, jul.darf, jul.pendente], [0, true, 0, 6]);
    assert.deepEqual([ago.imposto, ago.darf, ago.pendente, ago.prazo], [4.5, 10.5, 0, '2031-09-30']);
});

test('ações: último dia útil pula fim de semana, feriados móveis e 31/12', () => {
    assert.equal(ultimoDiaUtil(2031, 5), '2031-05-30');  // 31 é sábado
    assert.equal(ultimoDiaUtil(2031, 12), '2031-12-30'); // 31/12 sem expediente
    assert.equal(ultimoDiaUtil(2028, 2), '2028-02-25');  // 28 e 29 são Carnaval
    assert.equal(ultimoDiaUtil(2029, 3), '2029-03-29');  // 30 é Sexta-feira Santa
});

test('ações: resumo anual para a declaração', () => {
    assert.deepEqual(anosDeclaracao(OPERACOES_IR, PROVENTOS_IR), [2032, 2031]);
    const a = resumoAnual(OPERACOES_IR, PROVENTOS_IR, 2031);
    assert.deepEqual(a.bens, [
        { ticker: 'AAAA4F', anterior: 0, atual: 500 },
        { ticker: 'BBBB3', anterior: 0, atual: 500 },
    ]);
    assert.deepEqual(a.dividendos, { lista: [{ ticker: 'AAAA4F', valor: 12.34 }, { ticker: 'BBBB3', valor: 5 }], total: 17.34 });
    assert.deepEqual(a.jcp, { lista: [{ ticker: 'AAAA4F', valor: 8.5 }], total: 8.5 });
    assert.equal(a.lucroIsento, 150);
    const b = resumoAnual(OPERACOES_IR, PROVENTOS_IR, 2032);
    assert.deepEqual(b.bens.map(x => [x.ticker, x.anterior, x.atual]), [['AAAA4F', 500, 500], ['BBBB3', 500, 500]]);
    assert.equal(b.dividendos.total, 3);
    assert.equal(b.lucroIsento, 0);
});

test('vários FIIs: agrupa por ticker, preço médio e soma dos resultados', () => {
    const compras = [
        { tipo: 'fii', data: '2031-03-10', ticker: 'QRST11', cotas: 2, preco: 100 },
        { tipo: 'fii', data: '2031-01-10', ticker: 'WXYZ11', cotas: 10, preco: 10 },
        { tipo: 'fii', data: '2031-02-10', ticker: 'WXYZ11', cotas: 10, preco: 11, origem: 'rendimento' },
        { tipo: 'fii', data: '2030-12-10', cotas: 1, preco: 9 }, // entrada antiga, sem ticker
    ];
    const grupos = fiisPorTicker(compras);
    assert.deepEqual([...grupos.keys()], ['FII', 'WXYZ11', 'QRST11']); // ordem da primeira compra
    assert.equal(grupos.get('WXYZ11').length, 2);
    perto(precoMedioFii(grupos.get('WXYZ11')), 10.5); // (100 + 110) / 20
    assert.equal(precoMedioFii([]), 0);

    const a = { investido: 100, reinvestido: 10, patrimonioHoje: 120, patrimonio: 500, real: 300, rendaMensal: 5, rendaMensalReal: 3, rendaGastavel: 2, rendaGastavelReal: 1 };
    const b = { investido: 200, reinvestido: 0, patrimonioHoje: 210, patrimonio: 700, real: 400, rendaMensal: 6, rendaMensalReal: 4, rendaGastavel: 3, rendaGastavelReal: 2 };
    assert.deepEqual(somarFiis([a, null, b]), { investido: 300, reinvestido: 10, patrimonioHoje: 330, patrimonio: 1200, real: 700, rendaMensal: 11, rendaMensalReal: 7, rendaGastavel: 5, rendaGastavelReal: 3 });
    assert.equal(somarFiis([null]), null);
});

// ------------------------------------------------------------------ gráfico de cotação
const DIA = 86400000;
const pregoes = [ // fictícios: 5 dias seguidos
    { t: 1 * DIA, maxima: 10.5, minima: 9.8, fechamento: 10 },
    { t: 2 * DIA, maxima: 10.8, minima: 9.9, fechamento: 10.6 },
    { t: 3 * DIA, maxima: 11.2, minima: 10.4, fechamento: 11 },
    { t: 4 * DIA, maxima: 11.1, minima: 9.5, fechamento: 9.7 },
    { t: 5 * DIA, maxima: 10.2, minima: 9.6, fechamento: 10 },
];

test('resumoPeriodo: mínima e máxima vêm das mínimas e máximas do dia, não do fechamento', () => {
    const r = resumoPeriodo(pregoes, 1 * DIA, 10.2);
    assert.equal(r.pontos.length, 4); // pregões depois do início
    assert.deepEqual(r.minima, { valor: 9.5, t: 4 * DIA });
    assert.deepEqual(r.maxima, { valor: 11.2, t: 3 * DIA });
    assert.deepEqual(r.base, { valor: 10, t: 1 * DIA }); // fechamento do pregão antes do período
    assert.ok(Math.abs(r.variacao - 0.02) < 1e-12); // 10,2 ÷ 10 − 1
});

test('resumoPeriodo: sem pregão antes do período, a base é o primeiro do período', () => {
    const r = resumoPeriodo(pregoes, 0, 11);
    assert.equal(r.pontos.length, 5);
    assert.deepEqual(r.base, { valor: 10, t: 1 * DIA });
    assert.ok(Math.abs(r.variacao - 0.1) < 1e-12);
    assert.deepEqual(r.minima, { valor: 9.5, t: 4 * DIA });
});

test('resumoPeriodo: sem pregões no período devolve null', () => {
    assert.equal(resumoPeriodo(pregoes, 5 * DIA, 10), null);
    assert.equal(resumoPeriodo([], 0, 10), null);
});

// ------------------------------------------------------------------
// Bitcoin (valores fictícios; esperados calculados à mão)
// ------------------------------------------------------------------
const btc = (data, quantidade, valor, venda) => ({ tipo: 'bitcoin', data, quantidade, valor, ...(venda ? { operacao: 'venda' } : {}) });

test('bitcoin: posição pelo custo médio e etapa da escada de vendas', () => {
    const aportes = [
        btc('2031-01-10', 0.01, 3000),
        btc('2031-02-10', 0.01, 1000),
        btc('2031-03-10', 0.01, 4000, true),
    ];
    const c = carteiraBitcoin(aportes, 400000);
    perto(c.quantidade, 0.01);
    perto(c.investido, 2000);
    perto(c.precoMedio, 200000);
    perto(c.liquido, 0);
    perto(c.lucroRealizado, 2000);
    perto(c.atual, 4000);
    perto(c.lucro, 2000);
    perto(c.lucroPct, 1);
    assert.equal(c.etapa, 1);
    // compra depois da venda zera a etapa
    assert.equal(carteiraBitcoin([...aportes, btc('2031-04-01', 0.01, 1500)]).etapa, 0);
    // sem cotação
    const s = carteiraBitcoin(aportes);
    assert.equal(s.atual, null);
    assert.equal(s.lucro, null);
    // sem nada
    assert.equal(carteiraBitcoin([]).precoMedio, null);
});

test('bitcoin: sem posição, compra quando cai 50% da máxima em dólar', () => {
    // máxima US$ 100 mil; dólar a R$ 5 → gatilho R$ 250 mil
    const vazia = carteiraBitcoin([]);
    const r = estrategiaBitcoin({ carteira: vazia, preco: 250000, precoUsd: 50000, maximaUsd: 100000, patrimonio: 100000 });
    assert.equal(r.gatilhos.length, 1);
    perto(r.gatilhos[0].preco, 250000);
    assert.equal(r.gatilhos[0].estado, 'agora');
    assert.equal(r.sinal.tipo, 'comprar');
    perto(r.sinal.valor, 10000);
    perto(r.teto.limite, 10000);
    perto(r.teto.parte, 0);

    const longe = estrategiaBitcoin({ carteira: vazia, preco: 300000, precoUsd: 60000, maximaUsd: 100000, patrimonio: 100000 });
    assert.equal(longe.sinal.tipo, 'aguardar');
    assert.equal(longe.sinal.motivo, 'longe');
    perto(longe.gatilhos[0].distancia, 250000 / 300000 - 1);

    // sem patrimônio (falta cotação): compra sem valor e sem teto
    const semP = estrategiaBitcoin({ carteira: vazia, preco: 250000, precoUsd: 50000, maximaUsd: 100000, patrimonio: null });
    assert.equal(semP.sinal.tipo, 'comprar');
    assert.equal(semP.sinal.valor, null);
    assert.equal(semP.teto, null);
});

test('bitcoin: com posição, vende 50% no dobro do preço médio; régua em ordem', () => {
    const c = carteiraBitcoin([btc('2031-01-10', 0.05, 10000)]); // preço médio R$ 200 mil
    const r = estrategiaBitcoin({ carteira: c, preco: 420000, precoUsd: 84000, maximaUsd: 100000, patrimonio: 100000 });
    assert.deepEqual(r.gatilhos.map(g => [g.id, g.preco, g.estado]), [
        ['venda3', 800000, 'aguardando'],
        ['venda2', 600000, 'aguardando'],
        ['venda1', 400000, 'agora'],
        ['base', 200000, 'referencia'],
        ['mais', 100000, 'aguardando'],
    ]);
    assert.equal(r.sinal.tipo, 'vender');
    assert.equal(r.sinal.gatilho, 'venda1');
    perto(r.sinal.quantidade, 0.025);
    perto(r.sinal.valor, 10500);
    perto(r.teto.parte, 0.21);
    perto(r.teto.cabe, 0);
});

test('bitcoin: compra inicial continua enquanto o custo não chega a 10% do patrimônio', () => {
    // pagou R$ 2 mil; patrimônio R$ 100 mil → custo 2%: ainda na compra inicial
    const c = carteiraBitcoin([btc('2031-01-10', 0.01, 2000)]); // preço médio R$ 200 mil
    const r = estrategiaBitcoin({ carteira: c, preco: 150000, precoUsd: 30000, maximaUsd: 100000, patrimonio: 100000 });
    assert.equal(r.formacao, true);
    perto(r.teto.custo, 0.02);
    assert.deepEqual(r.gatilhos.map(g => [g.id, g.estado]), [['compra', 'agora'], ['base', 'referencia']]);
    assert.equal(r.sinal.tipo, 'comprar');
    assert.equal(r.sinal.gatilho, 'compra');
    perto(r.sinal.valor, 10000 - 1500);
    // fora da zona (menos de 50% abaixo da máxima): aguarda, sem vender nem comprar mais
    const longe = estrategiaBitcoin({ carteira: c, preco: 450000, precoUsd: 90000, maximaUsd: 100000, patrimonio: 100000 });
    assert.equal(longe.formacao, true);
    assert.equal(longe.sinal.tipo, 'aguardar');
    assert.equal(longe.sinal.motivo, 'longe');
    assert.equal(longe.gatilhos.some(g => g.acao === 'vender'), false);
    // pelo valor de mercado o teto encheu, mas o custo não: aguarda por teto cheio
    const cheio = estrategiaBitcoin({ carteira: c, preco: 240000, precoUsd: 48000, maximaUsd: 100000, patrimonio: 22000 });
    assert.equal(cheio.formacao, true);
    assert.equal(cheio.sinal.motivo, 'teto-cheio');
    // sem patrimônio (falta cotação): continua comprando, sem valor
    const semP = estrategiaBitcoin({ carteira: c, preco: 150000, precoUsd: 30000, maximaUsd: 100000, patrimonio: null });
    assert.equal(semP.formacao, true);
    assert.equal(semP.sinal.tipo, 'comprar');
    assert.equal(semP.sinal.valor, null);
    // custo chegou a 10%: acaba a compra inicial, começam vendas e comprar mais
    const completo = carteiraBitcoin([btc('2031-01-10', 0.01, 2000), btc('2031-02-10', 0.04, 8000)]);
    const depois = estrategiaBitcoin({ carteira: completo, preco: 150000, precoUsd: 30000, maximaUsd: 100000, patrimonio: 100000 });
    assert.equal(depois.formacao, false);
    assert.equal(depois.sinal.tipo, 'aguardar'); // caiu 25% do preço médio: ainda não é o comprar mais
    assert.equal(depois.gatilhos.some(g => g.id === 'compra'), false);
    // depois de uma venda não volta à compra inicial, mesmo com custo abaixo de 10%
    const vendeu = carteiraBitcoin([btc('2031-01-10', 0.01, 2000), btc('2031-03-10', 0.005, 2000, true)]);
    assert.equal(estrategiaBitcoin({ carteira: vendeu, preco: 150000, precoUsd: 30000, maximaUsd: 100000, patrimonio: 100000 }).formacao, false);
    // vendeu tudo e comprou de novo: nova compra inicial
    const deNovo = carteiraBitcoin([btc('2031-01-10', 0.01, 2000), btc('2031-03-10', 0.01, 4000, true), btc('2031-05-10', 0.01, 1500)]);
    assert.equal(deNovo.vendasPosicao, 0);
    assert.equal(estrategiaBitcoin({ carteira: deNovo, preco: 150000, precoUsd: 30000, maximaUsd: 100000, patrimonio: 100000 }).formacao, true);
});

test('bitcoin: comprar mais só com queda de 50% sobre o preço médio e espaço no teto', () => {
    const c = carteiraBitcoin([btc('2031-01-10', 0.05, 10000)]); // custo = 10% de R$ 100 mil
    const quase = estrategiaBitcoin({ carteira: c, preco: 120000, precoUsd: 24000, maximaUsd: 100000, patrimonio: 100000 });
    assert.equal(quase.formacao, false);
    assert.equal(quase.sinal.tipo, 'aguardar'); // caiu 40%: não compra
    const r = estrategiaBitcoin({ carteira: c, preco: 90000, precoUsd: 18000, maximaUsd: 100000, patrimonio: 100000 });
    assert.equal(r.sinal.tipo, 'comprar');
    assert.equal(r.sinal.gatilho, 'mais');
    perto(r.sinal.valor, 10000 - 4500);
    const cheio = estrategiaBitcoin({ carteira: c, preco: 90000, precoUsd: 18000, maximaUsd: 100000, patrimonio: 40000 });
    assert.equal(cheio.sinal.tipo, 'aguardar');
    assert.equal(cheio.sinal.motivo, 'teto-cheio');
});

test('bitcoin: depois de vender, próxima venda em × 3 e volta à base no preço médio', () => {
    const aportes = [btc('2031-01-10', 0.05, 10000), btc('2031-02-10', 0.025, 10500, true)];
    const c = carteiraBitcoin(aportes);
    perto(c.precoMedio, 200000);
    const base = estrategiaBitcoin({ carteira: c, preco: 190000, precoUsd: 38000, maximaUsd: 100000, patrimonio: 100000 });
    assert.equal(base.sinal.tipo, 'comprar');
    assert.equal(base.sinal.gatilho, 'base');
    perto(base.sinal.valor, 10000 - 0.025 * 190000);
    assert.equal(base.gatilhos.find(g => g.id === 'venda1').estado, 'feito');
    assert.equal(base.gatilhos.some(g => g.id === 'mais'), false);

    const alta = estrategiaBitcoin({ carteira: c, preco: 650000, precoUsd: 130000, maximaUsd: 100000, patrimonio: 100000 });
    assert.equal(alta.sinal.tipo, 'vender');
    assert.equal(alta.sinal.gatilho, 'venda2');
    perto(alta.sinal.quantidade, 0.0125);

    const tres = carteiraBitcoin([...aportes, btc('2031-03-10', 0.0125, 8000, true), btc('2031-04-10', 0.00625, 5000, true)]);
    assert.equal(tres.etapa, 3);
    const fim = estrategiaBitcoin({ carteira: tres, preco: 900000, precoUsd: 180000, maximaUsd: 180000, patrimonio: 100000 });
    assert.equal(fim.sinal.tipo, 'aguardar');
    assert.equal(fim.sinal.motivo, 'fim-das-vendas');
});

test('bitcoin: IR mês a mês (isenção de R$ 35 mil, 15% sobre o lucro, DARF mínimo)', () => {
    const aportes = [
        btc('2031-01-05', 1, 100000),
        btc('2031-03-10', 0.2, 40000, true),  // custo 20 mil, lucro 20 mil, vendas > 35 mil
        btc('2031-05-10', 0.1, 30000, true),  // lucro 20 mil, isento
        btc('2031-06-10', 0.1, 5000, true),   // prejuízo 5 mil
        btc('2031-07-15', 0.5, 40000, true),  // prejuízo 10 mil, vendas > 35 mil
    ];
    const m = apuracaoBitcoin(aportes);
    assert.deepEqual(m.map(x => [x.mes, x.vendas, x.lucro, x.isento, x.imposto, x.darf, x.prazo]), [
        ['2031-03', 40000, 20000, false, 3000, 3000, '2031-04-30'],
        ['2031-05', 30000, 20000, true, 0, 0, null],
        ['2031-06', 5000, -5000, true, 0, 0, null],
        ['2031-07', 40000, -10000, false, 0, 0, null],
    ]);
    // imposto abaixo de R$ 10 fica para o mês seguinte
    const pequeno = apuracaoBitcoin([
        btc('2031-01-05', 1, 100000),
        btc('2031-02-10', 0.36, 36050, true), // lucro 50 → 7,50
        btc('2031-03-10', 0.36, 36020, true), // lucro 20 → 3,00; total 10,50
    ]);
    assert.deepEqual(pequeno.map(x => [x.imposto, x.darf, x.pendente]), [[7.5, 0, 7.5], [3, 10.5, 0]]);

    perto(vendasBitcoinNoMes(aportes, '2031-03'), 40000);
    perto(vendasBitcoinNoMes(aportes, '2031-04'), 0);
    assert.deepEqual(anosBitcoin([...aportes, btc('2033-01-01', 0.1, 1000)]), [2033, 2031]);
});

test('bitcoin: declaração (custo em 31/12 e lucro isento do ano)', () => {
    const aportes = [
        btc('2031-01-05', 1, 100000),
        btc('2031-05-10', 0.1, 30000, true), // lucro 20 mil, isento
        btc('2031-06-10', 0.1, 5000, true),  // prejuízo
        btc('2032-02-01', 0.2, 30000),
    ];
    const r31 = resumoAnualBitcoin(aportes, 2031);
    assert.equal(r31.anterior, 0);
    assert.equal(r31.atual, 80000);
    perto(r31.quantidade, 0.8);
    assert.equal(r31.lucroIsento, 20000);
    const r32 = resumoAnualBitcoin(aportes, 2032);
    assert.equal(r32.anterior, 80000);
    assert.equal(r32.atual, 110000);
    assert.equal(r32.lucroIsento, 0);
});

test('bitcoin: base da estratégia é a média de todas as compras, mesmo depois de vender e recomprar', () => {
    const aportes = [
        btc('2031-01-10', 1, 100000),
        btc('2031-02-10', 0.5, 100000, true),
        btc('2031-03-10', 0.5, 75000),
    ];
    const c = carteiraBitcoin(aportes);
    perto(c.precoMedio, 125000);              // custo médio (declaração): (50 mil + 75 mil) ÷ 1
    perto(c.precoMedioCompras, 175000 / 1.5); // todas as compras: 175 mil ÷ 1,5
    const r = estrategiaBitcoin({ carteira: c, preco: 240000, precoUsd: 48000, maximaUsd: 100000, patrimonio: 1000000 });
    perto(r.gatilhos.find(g => g.id === 'venda1').preco, 2 * 175000 / 1.5);
    assert.equal(r.sinal.tipo, 'vender');
});

test('FII: rendimento por cota pelo último mês com provento e cotas do fim do mês anterior', () => {
    const fii = (data, cotas, ticker = 'WXYZ11') => ({ tipo: 'fii', data, ticker, cotas, preco: 10 });
    const aportes = [fii('2031-01-10', 10), fii('2031-02-20', 5), fii('2031-03-05', 5), fii('2031-01-10', 7, 'QRST11')];
    const prov = (data, valor, ticker = 'WXYZ11') => ({ tipo: 'provento-fii', data, ticker, valor });
    const proventos = [prov('2031-02-14', 1), prov('2031-03-14', 1), prov('2031-03-20', 0.5)];
    // março: 1,50 recebido ÷ 15 cotas do fim de fevereiro (a compra de 05/03 não conta)
    assert.deepEqual(rendimentoPorCotaFii(aportes, proventos, 'WXYZ11'), { valor: 0.1, mes: '2031-03', cotas: 15 });
    assert.equal(rendimentoPorCotaFii(aportes, proventos, 'QRST11'), null); // sem provento
    assert.equal(rendimentoPorCotaFii([fii('2031-03-05', 5)], proventos, 'WXYZ11'), null); // sem cotas antes do mês
    assert.deepEqual(proventosFiiNoAno([...proventos, prov('2031-05-14', 0.7, 'QRST11'), prov('2032-01-14', 9)], 2031),
        { lista: [{ ticker: 'QRST11', valor: 0.7 }, { ticker: 'WXYZ11', valor: 2.5 }], total: 3.2 });
});

test('ações: venda simulada com lucro pelo custo médio e IR do mês', () => {
    const op = (data, ticker, quantidade, valor, operacao) => ({ tipo: 'acao', data, ticker, quantidade, valor, ...(operacao ? { operacao } : {}) });
    const base = [op('2031-01-10', 'AAAA4F', 100, 1000), op('2031-01-10', 'BBBB3F', 1000, 20000)];
    const venda = { data: '2031-03-05', ticker: 'AAAA4F', quantidade: 10, preco: 15 };
    // mês só com ela: isento
    assert.deepEqual(simularVendaAcao(base, venda), { quantidade: 10, valor: 150, lucro: 50, vendasMes: 150, isento: true, imposto: 0 });
    // mais do que tem: vende o que tem
    assert.equal(simularVendaAcao(base, { ...venda, quantidade: 200 }).quantidade, 100);
    // mês já tributável: 15% do lucro desta venda
    const tributavel = [...base, op('2031-03-02', 'BBBB3F', 900, 22500, 'venda')];
    const t = simularVendaAcao(tributavel, venda);
    assert.equal(t.isento, false);
    assert.equal(t.imposto, 7.5);
    // a venda faz o mês passar de R$ 20 mil: o lucro do mês inteiro passa a pagar
    const quase = [...base, op('2031-03-02', 'BBBB3F', 790, 19750, 'venda')];
    const q = simularVendaAcao(quase, { ...venda, quantidade: 100 });
    assert.deepEqual([q.vendasMes, q.isento, q.imposto], [21250, false, 667.5]);
});
