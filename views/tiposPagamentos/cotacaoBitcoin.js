const axios = require("axios");

async function obterCotacaoBitcoin() {
    const resposta = await axios.get("https://api.coinbase.com/v2/prices/BTC-BRL/spot", {
        timeout: 5000
    });
    const dados = resposta.data && resposta.data.data;
    const cotacao = Number(dados && dados.amount);
    if (!dados || dados.base !== "BTC" || dados.currency !== "BRL" ||
        typeof dados.amount !== "string" || !/^\d+(?:\.\d+)?$/.test(dados.amount) ||
        !Number.isFinite(cotacao) || cotacao <= 0) {
        throw new Error("Cotação BTC/BRL inválida");
    }
    return cotacao;
}

module.exports = { obterCotacaoBitcoin };
