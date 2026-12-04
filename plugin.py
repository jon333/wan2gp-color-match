import base64
import hashlib
from contextlib import nullcontext
from io import BytesIO
from pathlib import Path

import gradio as gr
from PIL import Image
from PIL.PngImagePlugin import PngInfo

from shared.utils.media_imports import open_import_file
from shared.utils import workspace_storage
from shared.utils.plugins import WAN2GPPlugin


def preview_index(files, payload):
    # Only open files already registered in this workspace. A Gradio preview
    # may point to the original file or to a cache copy with a different name.
    path_hint = Path(payload["path"])
    for index, entry in enumerate(files):
        if Path(entry).resolve() == path_hint:
            return index
    digest = payload.get("digest")
    matches = []
    if digest:
        for index, entry in enumerate(files):
            path = Path(entry)
            if not path.is_file() or path.stat().st_size != payload["size"]:
                continue
            with path.open("rb") as stream:
                if hashlib.sha256(stream.read()).hexdigest() == digest:
                    matches.append(index)
    if len(matches) == 1:
        return matches[0]
    named = [i for i in matches if Path(files[i]).name == path_hint.name]
    if len(named) == 1:
        return named[0]
    raise ValueError("Could not identify this preview uniquely in the current workspace.")

class ColorMatch(WAN2GPPlugin):
    def setup_ui(self):
        self.add_custom_js(Path(__file__).with_name("color-match.js").read_text(encoding="utf-8"))
        for name in ("get_gen_info", "gallery_update", "server_config", "service_for", "lock"):
            self.request_global(name)
        for name in ("state", "output", "last_choice"):
            self.request_component(name)

    def post_ui_setup(self, components):
        def bridge():
            button = gr.Button("Apply color correction", elem_id="wan-color-match-apply")
            payload = gr.JSON(visible=False)
            outcome = gr.Textbox(visible=False)
            event = button.click(
                self.apply_event, [self.state, payload], [self.output, self.last_choice, outcome],
                js="async () => [null, await window.wanColorMatchPayload()]",
                show_progress="hidden", api_name=False,
            )
            event.then(None, inputs=[outcome], js="message => window.wanColorMatchDone?.(message)")
            return payload
        self.insert_after("output", bridge)

    def apply_event(self, state, payload):
        try:
            gallery, selected = self.apply(state, payload)
            return gallery, selected, "ok"
        except Exception as error:
            return gr.skip(), gr.skip(), str(error)

    def apply(self, state, payload):
        gen = self.get_gen_info(state)
        service = self.service_for(state)
        host = workspace_storage.host_for_gen(gen)
        raw = base64.b64decode(payload["png"], validate=True)
        with Image.open(BytesIO(raw), formats=["PNG"]) as corrected:
            corrected.load()
            with host._mutation_lock if host else nullcontext():
                with self.lock:
                    files = gen["file_list"]
                    index = preview_index(files, payload)
                    source = Path(files[index])
                    metadata = PngInfo()
                    with Image.open(source) as original:
                        if corrected.size != original.size:
                            raise gr.Error("The corrected image dimensions differ from the selected result.")
                        for key, value in original.info.items():
                            if isinstance(value, str):
                                metadata.add_itxt(key, value)
                    directory = workspace_storage.output_config(self.server_config, state=state)["image_save_path"]
                    path, handle = open_import_file(directory, source.stem + "-color-matched.png")
                    try:
                        with handle:
                            corrected.save(handle, format="PNG", pnginfo=metadata)
                    except BaseException:
                        path.unlink(missing_ok=True)
                        raise
                    settings = gen["file_settings_list"]
                    settings.append(dict(settings[index]) if isinstance(settings[index], dict) else settings[index])
                    files.append(str(path))
                    selected = len(files) - 1
                    gen.update(selected=selected, last_selected=True, current_gallery_source="video")
                    visible_files = list(files)
        if service is not None:
            service.host_changed()
        return self.gallery_update(visible_files, selected, preview=True), selected
