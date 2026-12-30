const test = require("node:test");
const assert = require("node:assert/strict");
const ejs = require("ejs");
const axios = require("axios");
const { handlePayments } = require("./views/company/controller");
const { obterCotacaoBitcoin } = require("./views/tiposPagamentos/cotacaoBitcoin");

const service = {
    _id: "bitcoin-service",
    email: "company@example.com",
    developer: "professional@example.com",
    titleService: "Service",
    column: "postRev",
    tipoPagamento: "Bitcoin",
    valor: "100"
};
const query = {
    email: service.email,
    profissionalSel: service.developer,
    taskservice: service.titleService,
    typeuser: "test"
};
const sortable = (items) => ({
    sort() { return this; },
    async exec() { return items; }
});

async function loadPage(accounts, tasks = [service], selection = query, platformAccounts = [], quote = async () => 250000) {
    const models = {
        task: { find: () => sortable(tasks) },
        profissional: { find: () => sortable([{ email: service.developer, nome: "Professional" }]) },
        contasPagamentos: {
            find: (filter) => {
                assert.equal(filter.email, service.developer);
                assert.equal(filter.tipo, "Bitcoin");
                return sortable(accounts);
            }
        },
        contaPlataforma: { find: () => sortable(platformAccounts) }
    };
    const dependencies = {
        urlEncryption: { encryptQuery: () => "encrypted" },
        obterCotacaoBitcoin: quote,
        criarPagamentoBitcoinLightning: () => { throw new Error("Unexpected payment creation"); }
    };
    const result = await handlePayments({ query: { ...selection } }, models, dependencies);
    return ejs.renderFile("views/company/pagamento/index.html", result.data);
}

test("shows the selected professional's Bitcoin address and network without creating a payment", async () => {
    const html = await loadPage(
        [{ tipo: "Bitcoin", nome: "Professional", redeBTC: "btc", enderecoBTC: "example-bitcoin-address" }],
        [{ ...service, developer: "other@example.com", tipoPagamento: "PIX" }, service]
    );
    assert.match(html, /Account holder: Professional/);
    assert.match(html, /Network: btc/);
    assert.match(html, /Bitcoin address \(copy and paste\):/);
    assert.match(html, /readonly>example-bitcoin-address<\/textarea>/);
    assert.match(html, /id="professionalBitcoinAddress"[^>]*>example-bitcoin-address<\/textarea><br \/>\s*<button type="button" onclick="copyPaymentText\('professionalBitcoinAddress', 'professionalBitcoinCopyStatus'\)">Copy<\/button>/);
    assert.match(html, /Service amount: \$ 100,00/);
    assert.match(html, /Platform fee \(15%\): \$ 15,00/);
    assert.doesNotMatch(html, /name="buttonPay"/);
});

test("converts the service, fee and total to BTC using one quote", async () => {
    let calls = 0;
    const html = await loadPage([], [{ ...service, valor: "5000" }], query, [], async () => {
        calls++;
        return 250000;
    });
    assert.equal(calls, 1);
    assert.match(html, /Service amount: \$ 5000,00 \(≈ 0\.02000000 BTC\)/);
    assert.match(html, /Platform fee \(15%\): \$ 750,00 \(≈ 0\.00300000 BTC\)/);
    assert.match(html, /Total due: \$ 5750,00 \(≈ 0\.02300000 BTC\)/);
    assert.match(html, /Coinbase spot rate: 1 BTC = \$ 250\.000,00/);
    assert.match(html, /Rate checked at \d{4}-\d\d-\d\dT.*Z/);
    assert.match(html, /Network fees are not included/);
});

test("rounds separate Bitcoin payments to satoshis and sums them", async () => {
    const html = await loadPage([], [{ ...service, valor: "0,05" }], query, [], async () => 300000);
    assert.match(html, /Service amount: \$ 0,05 \(≈ 0\.00000017 BTC\)/);
    assert.match(html, /Platform fee \(15%\): \$ 0,01 \(≈ 0\.00000003 BTC\)/);
    assert.match(html, /Total due: \$ 0,06 \(≈ 0\.00000020 BTC\)/);
});

test("reports an unavailable quote without displaying BTC amounts", async () => {
    for (const quote of [async () => { throw new Error("offline"); }, async () => 0]) {
        const html = await loadPage([], [service], query, [], quote);
        assert.match(html, /Bitcoin conversion is unavailable/);
        assert.match(html, /Service amount: \$ 100/);
        assert.doesNotMatch(html, /≈.*BTC/);
    }
});

test("rejects invalid service amounts without requesting a quote", async () => {
    let calls = 0;
    const html = await loadPage([], [{ ...service, valor: "invalid" }], query, [], async () => {
        calls++;
        return 250000;
    });
    assert.equal(calls, 0);
    assert.match(html, /Unable to convert an invalid service amount/);
    assert.doesNotMatch(html, /NaN|≈.*BTC/);
});

test("does not fetch a quote until a Bitcoin service is selected", async () => {
    let calls = 0;
    await loadPage([], [service], { email: service.email, typeuser: "test" }, [], async () => {
        calls++;
        return 250000;
    });
    assert.equal(calls, 0);
});

test("fetches and validates the Coinbase BTC/BRL spot quote", async (t) => {
    const request = t.mock.method(axios, "get", async () => ({
        data: { data: { amount: "250000.50", base: "BTC", currency: "BRL" } }
    }));
    assert.equal(await obterCotacaoBitcoin(), 250000.5);
    assert.equal(request.mock.calls[0].arguments[0], "https://api.coinbase.com/v2/prices/BTC-BRL/spot");
    assert.equal(request.mock.calls[0].arguments[1].timeout, 5000);
    request.mock.mockImplementation(async () => ({ data: { data: { amount: "0", base: "BTC", currency: "BRL" } } }));
    await assert.rejects(obterCotacaoBitcoin(), /inválida/);
    request.mock.mockImplementation(async () => ({ data: { data: { amount: "250000", base: "BTC", currency: "USD" } } }));
    await assert.rejects(obterCotacaoBitcoin(), /inválida/);
});

test("reports a missing Bitcoin address", async () => {
    const html = await loadPage([]);
    assert.match(html, /No Bitcoin address is registered for the selected professional/);
    assert.doesNotMatch(html, /Bitcoin address \(copy and paste\):/);
    assert.doesNotMatch(html, /id="professionalBitcoinAddress"/);
});

test("warns when the Bitcoin network is missing or testnet", async () => {
    const noNetwork = await loadPage([{ tipo: "Bitcoin", enderecoBTC: "example-address" }]);
    assert.match(noNetwork, /Confirm the network with the professional/);
    const unknownNetwork = await loadPage([{ tipo: "Bitcoin", redeBTC: "unknown", enderecoBTC: "example-address" }]);
    assert.match(unknownNetwork, /Confirm the network with the professional/);
    const testnet = await loadPage([{ tipo: "Bitcoin", redeBTC: "testnet", enderecoBTC: "example-test-address" }]);
    assert.match(testnet, /do not send real Bitcoin to this address/);
});

test("shows the platform Bitcoin address and network without creating a payment", async () => {
    const platformAccounts = [
        { tipo: "PIX", enderecoBTC: "wrong-address" },
        { tipo: "Bitcoin", enderecoBTC: " platform-bitcoin-address ", redeBTC: " btc " }
    ];
    const html = await loadPage([{ tipo: "Bitcoin", redeBTC: "btc", enderecoBTC: "professional-bitcoin-address" }], [service], query, platformAccounts);
    assert.match(html, /readonly>professional-bitcoin-address<\/textarea>/);
    assert.match(html, /readonly>platform-bitcoin-address<\/textarea>/);
    assert.match(html, /id="platformBitcoinAddress"[^>]*>platform-bitcoin-address<\/textarea><br \/>\s*<button type="button" onclick="copyPaymentText\('platformBitcoinAddress', 'platformBitcoinCopyStatus'\)">Copy<\/button>/);
    assert.match(html, /Pay the professional and platform separately/);
    assert.doesNotMatch(html, /name="buttonPay"/);

    const oldRequest = await loadPage([], [service], { ...query, buttonPay: "Pay", tipoPagamento: "Bitcoin" }, platformAccounts);
    assert.match(oldRequest, /readonly>platform-bitcoin-address<\/textarea>/);
});

test("reports a missing platform address and warns about its network", async () => {
    const missing = await loadPage([]);
    assert.match(missing, /The platform Bitcoin address is not configured/);
    assert.doesNotMatch(missing, /id="platformBitcoinAddress"/);
    assert.match(await loadPage([], [service], query, [{ tipo: "Bitcoin", enderecoBTC: "platform-test-address" }]), /Confirm the platform network before sending Bitcoin/);
    assert.match(await loadPage([], [service], query, [{ tipo: "Bitcoin", enderecoBTC: "platform-test-address", redeBTC: "testnet" }]), /do not send real Bitcoin to this address/);
});
