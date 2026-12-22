// Quem jogou antes de as pranchas terem endereço tem a página antiga guardada pra jogar sem
// internet, e ela procura os arquivos em /p/assets, onde não há nada: a tela ficaria branca.
// O servidor responde esse pedido com este arquivo, que descarta a cópia antiga e recarrega.
// O progresso fica no localStorage, que não é tocado.
navigator.serviceWorker
  ?.getRegistrations()
  .then((all) => Promise.all(all.map((r) => r.unregister())))
  .then(() => location.reload())
