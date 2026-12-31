Project JobBoard (Freelancer)

### Install Librarys

npm install

librarys used

express
mongoose
nodemon
livereload
connect-livereload
path
ejs

### run localhost

npm run dev

Abra http://localhost:8080/. O LiveReload atualiza o navegador ao salvar arquivos HTML, incluindo os templates em `views`. Para ativar a recarga automática, inicie a aplicação com `npm run dev`; o servidor de recarga é iniciado junto com a aplicação.

### Criptografia dos parâmetros da URL

Os parâmetros de navegação são enviados em um único parâmetro `q`, criptografado com AES-256-GCM. Os formulários são enviados por POST para que credenciais e outros campos não apareçam na URL.

Em desenvolvimento, se `URL_ENCRYPTION_KEY` não estiver definida, a aplicação cria e reutiliza automaticamente uma chave local aleatória em `.url-encryption-key`. Esse arquivo é ignorado pelo Git; mantenha-o para que links criptografados continuem funcionando após reiniciar.

Em produção, configure `URL_ENCRYPTION_KEY` no ambiente do processo Node com uma chave aleatória de pelo menos 32 bytes. Gere uma chave com:

```text
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

No PowerShell, defina-a antes de iniciar a aplicação em produção:

```powershell
$env:URL_ENCRYPTION_KEY = "<chave-gerada>"
npm run dev
```

Use a mesma chave após reinicializações e em todas as instâncias do servidor. Não a grave no repositório nem a compartilhe. URLs antigas com parâmetros em texto puro devem ser substituídas: abra a página inicial e navegue usando os links e formulários do sistema.

### database used

mongodb-compass (localhost)

mongodb atlas (serv)

### Pagamento PIX

A tela gera dois QR Codes PIX estáticos e códigos copia e cola: um para o valor do serviço e outro para a taxa de 15%. Os pagamentos vão diretamente às chaves cadastradas, sem criar cobranças no Mercado Pago. Os dois códigos usam o nome e a cidade do perfil do profissional selecionado, e cada um usa a sua própria chave PIX. Na coleção MongoDB `contaPlataforma`, cadastre um documento com:

```text
tipo: "PIX"
tipochave: <cpf, cnpj, email, telefone ou aleatoria>
chave: <chave PIX>
```

Para telefone, inclua o código internacional `+55`. Se faltar nome ou cidade no perfil do profissional, ou uma chave válida, a tela informa o problema e não gera o QR Code correspondente. Os dados do perfil devem corresponder ao titular de ambas as chaves. O pagador deve conferir destinatário e valor no aplicativo do banco antes de confirmar. Os códigos são reutilizáveis; a tela não confirma o pagamento automaticamente.

### Pagamento Bitcoin

A tela financeira exibe os endereços do profissional e da plataforma para pagamentos separados, sem criar uma invoice. Na coleção `contaPlataforma`, cadastre um documento com os campos:

```text
tipo: "Bitcoin"
enderecoBTC: <endereço público da plataforma>
redeBTC: "btc"
```

Use `testnet` para testes; confirme a rede antes de enviar fundos. A tela consulta a cotação BTC/BRL da Coinbase ao carregar um serviço Bitcoin e apresenta estimativas em reais e BTC. Os valores em BTC são arredondados separadamente para satoshis e o total é a soma dos dois pagamentos. A cotação pode variar, não inclui taxas de rede e deve ser confirmada antes do pagamento. Se a consulta falhar, a tela informa que a conversão está indisponível.

### Pagamento por TED

A tela financeira apresenta os dados bancários para transferências manuais separadas ao profissional e à plataforma; não envia a TED. Na coleção `contaPlataforma`, cadastre um documento com os campos:

```text
tipo: "bancodeposito"
nome: <titular>
documento: <CPF ou CNPJ>
banco: <banco>
agencia: <agência numérica>
numeroConta: <conta>
tipoConta: <tipo da conta>
```

Todos os campos são necessários para exibir a conta da plataforma. A agência é numérica no modelo e não preserva zeros à esquerda.

A coleção é exclusiva da plataforma e separada de `contasPagamento`. Cadastre um documento por modalidade; se houver mais de um, será usado o primeiro por `_id`. Os dados antigos em variáveis de ambiente ou em outra coleção não são migrados automaticamente.