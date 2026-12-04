;(() => {
    if (window.wanColorMatchLoaded) return;
    window.wanColorMatchLoaded = true;
    const bridgeStyle=document.createElement('style');
    bridgeStyle.textContent='#wan-color-match-apply{display:none!important}';
    document.head.append(bridgeStyle);
    const detailed = 'img[data-testid="detailed-image"]';
    const previewSelector = '#gallery .preview';
    const buttonClass = 'wan-color-match';
    function reference() {
        const gallery = [...document.querySelectorAll('.amg-remove-selected .amg-image-gallery')]
            .find(node => node.getClientRects().length);
        return gallery?.querySelector('.thumbnail-small img, .thumbnail-lg img') || gallery?.querySelector(detailed);
    }
    function canvas(width, height) {
        const el = document.createElement('canvas');
        el.width = width;
        el.height = height;
        return el;
    }
    async function loadImage(src) {
        const url = new URL(src, document.baseURI);
        url.searchParams.delete('__wangp_gallery_preview');
        const image = new Image();
        image.src = url.href;
        await image.decode();
        return image;
    }
    function samples(image) {
        const ctx = canvas(64, 64).getContext('2d');
        ctx.drawImage(image, 0, 0, 64, 64);
        return ctx.getImageData(0, 0, 64, 64).data;
    }
    function median(values) {
        if (!values.length) return 0;
        values.sort((a,b) => a-b);
        return values[Math.floor(values.length / 2)];
    }
    // Fit a rotation and offset in two chroma channels. Median offsets and
    // residual trimming limit the influence of intentionally edited regions.
    function estimate(edit, ref) {
        const pairs = [];
        for (let i = 0; i < edit.length; i += 4) {
            if (edit[i+3] < 240 || ref[i+3] < 240) continue;
            const y = .299*edit[i] + .587*edit[i+1] + .114*edit[i+2];
            const z = .299*ref[i] + .587*ref[i+1] + .114*ref[i+2];
            if (Math.abs(y-z) > 40 || y < 12 || y > 243) continue;
            pairs.push([edit[i+2]-y, edit[i]-y, ref[i+2]-z, ref[i]-z]);
        }
        if (pairs.length < 64) throw Error('Too little matching image content. Check the reference and selected edit.');
        let selected = pairs, c = 1, s = 0, u = 0, v = 0;
        for (let pass = 0; pass < 3; pass++) {
            const mean = [0,0,0,0];
            for (const p of selected) for (let j=0; j<4; j++) mean[j] += p[j]/selected.length;
            let dot = 0, cross = 0, spread = 0;
            for (const [x,y,a,b] of selected) {
                const dx=x-mean[0], dy=y-mean[1];
                dot += dx*(a-mean[2]) + dy*(b-mean[3]);
                cross += dx*(b-mean[3]) - dy*(a-mean[2]);
                spread += dx*dx + dy*dy;
            }
            const angle = spread > selected.length*36 ? Math.atan2(cross,dot) : 0;
            c=Math.cos(angle); s=Math.sin(angle);
            u=median(selected.map(([x,y,a]) => a-c*x+s*y));
            v=median(selected.map(([x,y,,b]) => b-s*x-c*y));
            const error = ([x,y,a,b]) => Math.hypot(c*x-s*y+u-a,s*x+c*y+v-b);
            const cutoff = Math.max(3, 2*median(pairs.map(error)));
            selected = pairs.filter(p => error(p) <= cutoff);
        }
        return {c,s,u,v};
    }
    function correct(data, fit, strength) {
        const {c,s,u,v} = fit;
        for (let i=0; i<data.length; i+=4) {
            const r=data[i], g=data[i+1], b=data[i+2];
            const l=.299*r+.587*g+.114*b, x=b-l, y=r-l;
            const db=strength*((c-1)*x-s*y+u), dr=strength*(s*x+(c-1)*y+v);
            data[i]=r+dr; data[i+1]=g-(.299*dr+.114*db)/.587; data[i+2]=b+db;
        }
    }
    function render(image, fit, strength, scale) {
        const out=canvas(Math.max(1,Math.round(image.naturalWidth*scale)), Math.max(1,Math.round(image.naturalHeight*scale)));
        const ctx=out.getContext('2d');
        ctx.drawImage(image,0,0,out.width,out.height);
        const pixels=ctx.getImageData(0,0,out.width,out.height);
        correct(pixels.data,fit,strength);
        ctx.putImageData(pixels,0,0);
        return out;
    }
    async function openMatch(host) {
        const output=host.querySelector(detailed), ref=reference();
        const dialog=document.createElement('dialog');
        dialog.style.cssText='margin:auto;padding:16px;max-width:94vw;max-height:95vh;overflow:auto;background:#292e33;color:#eee;border:1px solid #606971;border-radius:8px';
        dialog.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:2em">
                <strong>Color Match</strong><button type="button">Close</button>
            </div>
            <p role="status">Loading reference and edit...</p>
            <div class="picture" style="position:relative;width:fit-content;margin:8px auto;overflow:hidden;cursor:ew-resize;touch-action:pan-y"></div>
            <div style="display:flex;align-items:center;flex-wrap:wrap;gap:12px">
                <label hidden>Strength <input type="range" min="0" max="100" value="100"> <output>100%</output></label>
                <button type="button" hidden>Apply to Result</button>
            </div>`;
        host.append(dialog);
        const [close,save]=dialog.querySelectorAll('button');
        const buttonStyle='border:1px solid #778188;border-radius:5px;padding:6px 14px;color:white;cursor:pointer;font-weight:600;';
        close.style.cssText=buttonStyle+'background:#424a50';
        save.style.cssText=buttonStyle+'background:#196665;border-color:#41918c;margin-left:auto';
        close.onclick=()=>dialog.close();
        dialog.addEventListener('close',()=>dialog.remove(),{once:true});
        dialog.showModal();
        const status=dialog.querySelector('p');
        try {
            if (!output?.src || !ref?.src) throw Error('Load the original as the first reference and select the edited image.');
            const [image,original]=await Promise.all([loadImage(output.src), loadImage(ref.src)]);
            if (!dialog.open) return;
            const fit=estimate(samples(image),samples(original));
            const slider=dialog.querySelector('input');
            const scale=Math.min(1,800/Math.max(image.naturalWidth,image.naturalHeight));
            const picture=dialog.querySelector('.picture');
            const width=Math.max(1,Math.round(image.naturalWidth*scale));
            const height=Math.max(1,Math.round(image.naturalHeight*scale));
            const surface=canvas(width,height), refPixels=canvas(width,height);
            surface.style.cssText='display:block;max-height:64vh;max-width:85vw;width:auto;height:auto';
            const refContext=refPixels.getContext('2d');
            refContext.fillStyle='#292e33';
            refContext.fillRect(0,0,width,height);
            // Use the same rounded preview dimensions for matching aspect ratios.
            const fitReference=Math.min(image.naturalWidth/original.naturalWidth,image.naturalHeight/original.naturalHeight);
            const rw=original.naturalWidth*fitReference*width/image.naturalWidth;
            const rh=original.naturalHeight*fitReference*height/image.naturalHeight;
            refContext.drawImage(original,(width-rw)/2,(height-rh)/2,rw,rh);
            const divider=document.createElement('div');
            divider.style.cssText='position:absolute;top:0;bottom:0;width:2px;background:#29beb4;pointer-events:none';
            picture.append(surface,divider);
            let correctedPreview, fraction=.5;
            function paintSplit() {
                const ctx=surface.getContext('2d'), cut=Math.round(fraction*width);
                ctx.clearRect(0,0,width,height);
                ctx.drawImage(correctedPreview,0,0);
                if (cut<width) ctx.drawImage(refPixels,cut,0,width-cut,height,cut,0,width-cut,height);
                divider.style.left=(100*cut/width)+'%';
            }
            function followPointer(event) {
                const rect=surface.getBoundingClientRect();
                if (!rect.width) return;
                fraction=Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width));
                paintSplit();
            }
            picture.onpointermove=picture.onpointerdown=followPointer;
            function preview() {
                correctedPreview=render(image,fit,slider.value/100,scale);
                paintSplit();
                dialog.querySelector('output').textContent=slider.value+'%';
            }
            preview();
            slider.oninput=preview;
            dialog.querySelector('label').hidden=false;
            save.hidden=false;
            status.textContent='Move across the image to compare. Left: corrected edit. Right: original reference.';
            const route=new URL(image.src).pathname;
            const marker=route.indexOf('/file=');
            const sourcePath=decodeURIComponent(marker<0 ? route : route.slice(marker+6));
            save.onclick=() => {
                const bridge=document.getElementById('wan-color-match-apply');
                if (!bridge) {
                    status.textContent='Restart Wan2GP and refresh this page to enable Apply to Result.';
                    return;
                }
                save.disabled=close.disabled=true;
                dialog.oncancel=e=>e.preventDefault();
                const strength=slider.value/100;
                window.wanColorMatchPayload=async () => {
                    const corrected=render(image,fit,strength,1);
                    const payload={path:sourcePath, png:corrected.toDataURL('image/png').split(',')[1]};
                    if (window.crypto?.subtle) {
                        const response=await fetch(image.src);
                        if (response.ok) {
                            const bytes=await response.arrayBuffer();
                            const hash=await crypto.subtle.digest('SHA-256',bytes);
                            payload.digest=Array.from(new Uint8Array(hash), n=>n.toString(16).padStart(2,'0')).join('');
                            payload.size=bytes.byteLength;
                        }
                    }
                    return payload;
                };
                window.wanColorMatchDone=message => {
                    delete window.wanColorMatchPayload;
                    delete window.wanColorMatchDone;
                    dialog.oncancel=null;
                    save.disabled=close.disabled=false;
                    if (message === 'ok') dialog.close();
                    else status.textContent=message || 'Could not apply the correction.';
                };
                status.textContent='Saving corrected result...';
                bridge.click();
            };
        } catch (error) { status.textContent=error.message; }
    }
    function attach() {
        const host=document.querySelector(previewSelector);
        const existing=host?.querySelector('.'+buttonClass);
        if (!host?.querySelector(detailed) || !reference()) {
            existing?.remove();
            return;
        }
        if (existing) return;
        const button=document.createElement('button');
        button.type='button'; button.className=buttonClass; button.textContent='Color Match';
        button.style.cssText='position:absolute;bottom:3.5em;right:8px;z-index:15;background:#25383e;color:white;border-radius:5px;padding:4px 8px';
        button.onclick=e=>{e.stopPropagation();openMatch(host);};
        host.append(button);
    }
    let pending=false;
    new MutationObserver(()=>{
        if (pending) return;
        pending=true;
        requestAnimationFrame(()=>{
            pending=false;
            attach();
        });
    }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','hidden','src']});
    attach();
})();
