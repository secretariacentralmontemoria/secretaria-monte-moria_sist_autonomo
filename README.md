# Secretaria — Centro Monte Moriá (versão autónoma)

Sistema **independente** em HTML/CSS/JS (não precisa da V26). Funciona offline depois de aberto e guarda os dados **no próprio navegador** (IndexedDB).

| Separador | Para quê |
|---|---|
| **Membros** | Base de membros: pesquisa, adicionar/editar com fotografia, eliminar, importar (JSON ou CSV) e exportar |
| **Cartão** | Cartão de membro em PVC (85,6 × 54 mm), campos da ficha editáveis, código de barras, impressão individual e em lote |
| **Presenças** | Registo por nº do cartão/leitor USB, câmara, biometria (passkey) ou nome; sessões; mensagens WhatsApp/SMS de ausência e aniversário com modelos editáveis |
| **Acta** | Escreve os assuntos; o sistema classifica, ordena, numera e redige a acta (Word/PDF) |
| **Carta de recomendação** | Casamento ou apresentação como membro; modelo padrão editável (Word/PDF) |
| **Definições** | Cabeçalho e logótipo, tema, PIN de administrador, cópia de segurança, histórico de alterações |

## Primeiros passos

1. **Definições** → confirme o cabeçalho e, se quiser, carregue o logótipo.
2. **Membros** → *Importar JSON/CSV* (aceita uma lista ou um objeto com `members`; CSV com cabeçalhos como Nome, Sexo, Telefone, Nº Cartão, Data de nascimento…) ou *+ Novo membro*.
3. **Definições** → *Definir PIN* (opcional): sem o PIN o sistema fica em «modo consulta».
4. Use os separadores. Faça uma **cópia de segurança** regularmente.

## Estrutura

```
index.html            HTML5 semântico (sem scripts nem estilos em linha; política CSP restrita)
css/app.css           estilos base: tema claro/escuro, telemóvel primeiro, foco visível, impressão
css/secretaria-extra.css   estilos dos módulos (cartão, presenças, documentos A4, impressão PVC)
js/logo.js            logótipo predefinido
js/host.js            «anfitrião»: armazenamento IndexedDB, janelas <dialog>, avisos, PIN (PBKDF2), tema
js/sec-core.js        núcleo: DOM seguro, validação, sanitização, Code 128, impressão, gerador de .docx
js/membros.js         separador Membros
js/sec-cartao.js  sec-presencas.js  sec-mensagens.js  sec-acta.js  sec-carta.js   módulos da Secretaria
js/definicoes.js      separador Definições
js/app.js             arranque
```

## Publicar no GitHub Pages

O repositório **não contém dados de pessoas** (os dados ficam no navegador de cada utilizador), por isso pode ser público.

1. Envie todo o conteúdo desta pasta para um repositório (mantendo `css/` e `js/`).
2. Settings → Pages → *Deploy from a branch* → `main` / `/ (root)`.
3. Abra `https://<utilizador>.github.io/<repositório>/`. O HTTPS é necessário para a câmara e a biometria.

## Segurança e privacidade

- Todo o texto de membros, importações e modelos entra no ecrã como **texto** (nunca como HTML); ficheiros importados passam por uma lista de campos permitidos, limites de tamanho e validação; fotografias e logótipos só aceitam PNG/JPEG/WebP.
- A política CSP bloqueia scripts e estilos que não venham dos ficheiros do site.
- O **PIN** (PBKDF2, 150 000 iterações, nunca guardado em claro) impede alterações acidentais ou de terceiros **neste dispositivo**; **não encripta** os dados do navegador. Se o esquecer: *Esqueci o PIN* descarrega uma cópia e apaga os dados; depois restaure a cópia desmarcando «Manter o PIN».
- Cada navegador/dispositivo tem a sua própria base. Para levar os dados para outro dispositivo: *Descarregar cópia de segurança* → *Restaurar cópia*. Os ficheiros de cópia contêm dados pessoais: não os publique.
- Se abrir o sistema em dois separadores, o segundo avisa que os dados mudaram: recarregue para evitar perder alterações.

## Limites a conhecer

- **SMS/WhatsApp**: o sistema gera a fila de mensagens, mas uma página estática não envia sozinha: o envio é um toque por mensagem (WhatsApp ou aplicação de SMS), ou por um *gateway* HTTPS seu (opcional).
- **Biometria**: impressão digital/rosto/PIN do dispositivo (passkey); exige HTTPS ou `localhost` (não funciona abrindo o ficheiro directamente). Leitores USB de impressão digital não são suportados.
- **Câmara**: leitura por `BarcodeDetector` (Chrome/Edge); noutros navegadores use um leitor USB/Bluetooth.

## Testes

Bateria automática em Chromium: 44 verificações nesta versão (membros, importação JSON/CSV, persistência, PIN, cópia de segurança incluindo ficheiros maliciosos, biometria com autenticador virtual, módulos e documentos Word) mais as 75 dos módulos partilhados; sem erros de consola nem violações da CSP; sem excesso de largura em ecrãs de 390 px.
