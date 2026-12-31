const mongoose = require("mongoose");
var Schema = mongoose.Schema;

var contaPlataforma = new Schema({
    nome: String,
    cidade: String,
    email: String,
    tipo: String,
    documento: String,
    redeBTC: String,
    enderecoBTC: String,
    banco: String,
    agencia: Number,
    numeroConta: String,
    tipoConta: String,
    tipochave: String,
    chave: String,
    dataCriacao: { type: Date, default: Date.now },
    produto: String
},{collection:"contaPlataforma"})

var contaPlataforma = mongoose.model("contaPlataforma",contaPlataforma);

module.exports = contaPlataforma;