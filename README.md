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

### Chave PIX da plataforma

Para exibir a chave PIX da plataforma e um QR code para copiá-la, configure `CHAVE_PIX_PLATAFORMA` em `dev.env.js` ou na variável de ambiente do processo. O valor de `dev.env.js` tem prioridade. O QR code contém apenas a chave; ele não é um QR code de pagamento.

### Pagamento Bitcoin

A tela financeira exibe os endereços do profissional e da plataforma para pagamentos separados, sem criar uma invoice. Configure o endereço público e a rede da plataforma no ambiente do processo:

```text
ENDERECO_BITCOIN_PLATAFORMA=<endereço público da plataforma>
REDE_BITCOIN_PLATAFORMA=btc
```

Use `testnet` para testes; confirme a rede antes de enviar fundos. Os valores da tela estão em reais e não são convertidos automaticamente para Bitcoin.

### Pagamento por TED

A tela financeira apresenta os dados bancários para transferências manuais separadas ao profissional e à plataforma; não envia a TED. Configure a conta da plataforma no ambiente do processo:

```text
TITULAR_CONTA_PLATAFORMA=<titular>
DOCUMENTO_CONTA_PLATAFORMA=<CPF ou CNPJ>
BANCO_CONTA_PLATAFORMA=<banco>
AGENCIA_CONTA_PLATAFORMA=<agência>
NUMERO_CONTA_PLATAFORMA=<conta>
TIPO_CONTA_PLATAFORMA=<tipo da conta>
```

Todos os campos são necessários para exibir a conta da plataforma.