/* app.js — arranque: carrega os dados e pinta a primeira vista (depois de todos os módulos estarem registados) */
'use strict';
boot().catch((e) => { console.error(e); MMUI.toast(`Erro ao iniciar: ${e.message}`, 'err'); });
