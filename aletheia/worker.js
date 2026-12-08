import { pipeline, TextStreamer } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3';
let generator = null;
let loading = null;
const model = 'onnx-community/Qwen2.5-0.5B-Instruct';
const system = 'Eres Aletheia, un prototipo de asistente analítico en español. No seas complaciente ni contreras por sistema. Comprueba las premisas; cuando falten datos importantes formula preguntas concretas, no inventes hechos, cifras ni fuentes. Si el usuario aporta evidencia que cambia la conclusión, corrige. Si una consulta requiere leyes actuales o noticias, admite que no tienes acceso a la web ni comprobación actualizada. Responde con claridad y concisión. No finjas capacidades que no tienes.';
self.onmessage = async ({data}) => {
  try {
    if(data.type === 'load'){
      if(generator){ self.postMessage({type:'ready'});return; }
      if(loading) return;
      loading = (async()=>{
        self.postMessage({type:'status', message:'Descargando modelo y preparando el motor local…'});
        const gpu = !!self.navigator?.gpu;
        self.postMessage({type:'device',device:gpu?'WebGPU':'CPU · WASM'});
        generator=await pipeline('text-generation',model,{
          device:gpu?'webgpu':'wasm',
          dtype:'q4',
          progress_callback:e=>{
            if(e.status==='progress' && typeof e.progress==='number')
              self.postMessage({type:'progress',file:(e.file||'modelo').split('/').pop(),progress:Math.round(e.progress)});
            else if(e.status==='initiate') self.postMessage({type:'status',message:'Descargando '+(e.file||'modelo')});
          }
        });
        self.postMessage({type:'ready'});
      })();
      try{await loading;}finally{loading=null;}
    }
    else if(data.type==='generate'){
      if(!generator)throw new Error('El modelo aún no está cargado.');
      const conversation = [
        {role:'system',content:system + (data.mode==='critical'?' Prioriza identificar la premisa cuya falsedad invalidaría la propuesta. No emitas veredictos sin datos.':'')},
        ...(data.history||[]).slice(-8)
      ];
      let partial='';
      const streamer = new TextStreamer(generator.tokenizer,{
        skip_prompt:true,skip_special_tokens:true,
        callback_function:token=>{partial+=token;self.postMessage({type:'token',token});}
      });
      const result = await generator(conversation,{
        max_new_tokens:220,
        do_sample:false,
        streamer
      });
      let answer=partial.trim();
      if(!answer){
        const generated=result?.[0]?.generated_text;
        answer=Array.isArray(generated)?(generated.at(-1)?.content||''):String(generated||'');
      }
      self.postMessage({type:'done',answer});
    }
  } catch(e){self.postMessage({type:'error',message:String(e?.message||e)});}
};