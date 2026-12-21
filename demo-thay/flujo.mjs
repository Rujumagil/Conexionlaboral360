export const profile=Object.freeze({id:"thay",role:"reclutamiento",mode:"demo",runtimeEnabled:false});
const flow={
  "inicio": [
    "Hola, soy Thay, agente de IA de reclutamiento. Esta es una vacante ficticia de auxiliar de almacén. ¿Qué te gustaría revisar?",
    [
      [
        "turno",
        "Conocer el turno"
      ],
      [
        "entrevista",
        "Probar la preentrevista"
      ],
      [
        "persona",
        "Pedir atención de RH"
      ]
    ]
  ],
  "turno": [
    "En este ejemplo el turno es matutino. No tengo un sueldo confirmado. ¿Quieres ver cómo seguiría el proceso?",
    [
      [
        "entrevista",
        "Probar la preentrevista"
      ],
      [
        "persona",
        "Pedir atención de RH"
      ],
      [
        "inicio",
        "Volver al inicio"
      ]
    ]
  ],
  "entrevista": [
    "¿El turno matutino te funciona?",
    [
      [
        "matutino",
        "Sí, me funciona"
      ],
      [
        "otro",
        "Prefiero otro turno"
      ],
      [
        "persona",
        "Prefiero hablar con RH"
      ]
    ]
  ],
  "matutino": [
    "En un proceso real resumiría tu preferencia de turno para RH. El equipo confirma la disponibilidad y decide si agenda una entrevista.",
    [
      [
        "persona",
        "Ver el paso a RH"
      ],
      [
        "inicio",
        "Reiniciar"
      ]
    ]
  ],
  "otro": [
    "No tengo otro turno confirmado. RH puede revisar alternativas contigo. Tu respuesta no descarta la postulación automáticamente.",
    [
      [
        "persona",
        "Ver el paso a RH"
      ],
      [
        "inicio",
        "Reiniciar"
      ]
    ]
  ],
  "persona": [
    "En operación, RH revisaría el caso y se encargaría del siguiente paso. Esta demo no envió mensajes ni registró una postulación.",
    [
      [
        "inicio",
        "Reiniciar"
      ]
    ]
  ]
};
export function step(id="inicio"){
  if(!Object.hasOwn(flow,id))id="inicio";
  const [message,choices]=flow[id];
  return {id,message,choices:choices.map(([id,label])=>({id,label}))};
}
export function advance(state,choice){
  const current=step(state);
  return current.choices.some(x=>x.id===choice)?step(choice):current;
}
