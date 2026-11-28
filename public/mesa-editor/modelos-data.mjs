export const models = [
  {
    id:'abertura',
    group:'Páginas',
    name:'Página de abertura',
    projectName:'Forma e matéria',
    format:'horizontal',
    formatLabel:'Horizontal / 16:9',
    signatureLabel:'LABMATTAR / IDENTIDADE VISUAL',
    layout:{margin:8,width:74,position:50,scale:95},
    pages:[
      {
        name:'Abertura',
        title:'Forma\ne matéria',
        titleFonts:['univers','perpetua','perpetua'],
        body:'Práticas e processos em arte, alimento e experiência.',
        color:'blue',
        ink:'white',
      },
    ],
  },
  {
    id:'leitura',
    group:'Páginas',
    name:'Página de leitura',
    projectName:'Práticas e processos',
    format:'a4',
    formatLabel:'A4 vertical / 210 × 297 mm',
    signatureLabel:'LABMATTAR / ESTUDO EDITORIAL',
    layout:{margin:8,width:100,position:14,scale:95},
    pages:[
      {
        name:'Leitura',
        title:'Práticas e processos',
        body:'A pesquisa material começa pelo gesto. O alimento, o espaço e os objetos orientam como a experiência é construída.\n\nA documentação acompanha esse percurso, relacionando as escolhas de realização aos registros da obra.',
      },
    ],
  },
  {
    id:'proposta',
    group:'Documentos',
    name:'Proposta',
    projectName:'Proposta de projeto',
    format:'a4',
    formatLabel:'A4 vertical / 210 × 297 mm',
    signatureLabel:'LABMATTAR / PROPOSTA COMERCIAL',
    layout:{margin:8,width:100,position:11,scale:92},
    pages:[
      {
        name:'Proposta e escopo',
        title:'Proposta de projeto',
        titleFonts:['univers','perpetua','perpetua'],
        body:'Destinatário · [instituição]\nReferência · [projeto, versão e data]\n\nConcepção de uma experiência artística em diálogo com o contexto da instituição. O escopo prevê pesquisa, direção artística e desenvolvimento. A produção será dimensionada conforme espaço, público e equipe.',
        layout:{position:14,scale:100},
      },
      {
        name:'Condições comerciais',
        title:'Condições comerciais',
        body:'Cronograma · [etapas e datas]\nResponsabilidades · [contratante e equipe]\nInvestimento e pagamento · [valores, itens e vencimentos]\nValidade · [prazo da proposta]\n\nAlterações de escopo serão acordadas antes da realização.',
      },
      {
        name:'Próximos passos e aceite',
        title:'Próximos passos\ne aceite',
        body:'Confirmar o escopo, as condições de realização e a disponibilidade das equipes.\n\nAceite · [nome e função do responsável, data e forma de confirmação].',
      },
    ],
  },
  {
    id:'documento-editorial',
    group:'Documentos',
    name:'Documento editorial',
    projectName:'Dossiê de projeto',
    format:'a4',
    formatLabel:'A4 vertical / 210 × 297 mm',
    signatureLabel:'LABMATTAR / DOSSIÊ DE PROJETO',
    layout:{margin:8,width:100,position:11,scale:92},
    pages:[
      {
        name:'Abertura do dossiê',
        title:'Dossiê de projeto',
        titleFonts:['univers','perpetua','perpetua'],
        body:'Gastroperformance e food design. Conceito, pesquisa e realização de uma experiência artística.',
        color:'black',
        ink:'white',
        layout:{position:42,scale:103},
      },
      {
        name:'Conceito e desenvolvimento',
        title:'Conceito e processos',
        body:'Conceito · A experiência aproxima alimento, matéria e participação.\n\nProcessos · Ensaios visuais e sensoriais orientam a escolha de materiais e a montagem.',
      },
      {
        name:'Ficha de realização',
        title:'Ficha de realização',
        body:'Projeto, ano e contexto · [obra, local e ocasião]\nAutoria e equipe · [créditos aprovados]\nConfiguração · [formato, duração e público]\nRecursos · [materiais, espaço e equipe]\nDocumentação · [registros, créditos e autorizações]',
      },
    ],
  },
];

export const findModel = id => models.find(model => model.id === id);
