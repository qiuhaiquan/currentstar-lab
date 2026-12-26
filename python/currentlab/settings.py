"""AI provider settings & update compatibility for the Python edition."""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List

from . import __version__ as APP_VERSION

DEFAULT_UPDATE_SERVER = "http://qhq-webside.cc:18765"

PROVIDERS: Dict[str, Dict[str, Any]] = {
    "local": {"name": "本地规则引擎（无需 Key）", "protocol": "local", "baseUrl": "", "model": "", "needsKey": False},
    "openai": {"name": "OpenAI", "protocol": "openai", "baseUrl": "https://api.openai.com/v1", "model": "gpt-4o-mini", "needsKey": True},
    "deepseek": {"name": "DeepSeek", "protocol": "openai", "baseUrl": "https://api.deepseek.com/v1", "model": "deepseek-chat", "needsKey": True},
    "qwen": {"name": "通义千问 / DashScope", "protocol": "openai", "baseUrl": "https://dashscope.aliyuncs.com/compatible-mode/v1", "model": "qwen-plus", "needsKey": True},
    "moonshot": {"name": "Moonshot / Kimi", "protocol": "openai", "baseUrl": "https://api.moonshot.cn/v1", "model": "moonshot-v1-8k", "needsKey": True},
    "zhipu": {"name": "智谱 GLM", "protocol": "openai", "baseUrl": "https://open.bigmodel.cn/api/paas/v4", "model": "glm-4-flash", "needsKey": True},
    "openrouter": {"name": "OpenRouter", "protocol": "openai", "baseUrl": "https://openrouter.ai/api/v1", "model": "openai/gpt-4o-mini", "needsKey": True},
    "anthropic": {"name": "Anthropic Claude", "protocol": "anthropic", "baseUrl": "https://api.anthropic.com/v1", "model": "claude-3-5-haiku-latest", "needsKey": True},
    "gemini": {"name": "Google Gemini", "protocol": "gemini", "baseUrl": "https://generativelanguage.googleapis.com/v1beta", "model": "gemini-1.5-flash", "needsKey": True},
    "ollama": {"name": "Ollama 本地模型", "protocol": "openai", "baseUrl": "http://127.0.0.1:11434/v1", "model": "qwen2.5:7b", "needsKey": False},
    "custom": {"name": "自定义厂商", "protocol": "openai", "baseUrl": "", "model": "", "needsKey": False},
}


def config_path() -> Path:
    base = os.environ.get("CURRENTLAB_CONFIG_DIR")
    if base:
        return Path(base).expanduser() / "settings.json"
    return Path.home() / ".config" / "currentstar-lab" / "settings.json"


def default_settings() -> Dict[str, Any]:
    return {
        "ai": {"enabled": True, "provider": "local", "protocol": "openai", "apiKey": "", "baseUrl": "", "model": "", "temperature": 0.3},
        "update": {"serverUrl": DEFAULT_UPDATE_SERVER, "autoCheck": True},
    }


def _merge(base: Dict[str, Any], patch: Dict[str, Any]) -> Dict[str, Any]:
    out = dict(base)
    for k, v in (patch or {}).items():
        if isinstance(v, dict) and isinstance(base.get(k), dict):
            out[k] = _merge(base[k], v)
        else:
            out[k] = v
    return out


def load_settings() -> Dict[str, Any]:
    base = default_settings()
    try:
        p = config_path()
        if p.exists():
            return _merge(base, json.loads(p.read_text(encoding="utf-8")))
    except Exception:
        pass
    return base


def save_settings(patch: Dict[str, Any]) -> Dict[str, Any]:
    data = _merge(load_settings(), patch or {})
    p = config_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return data


def get_ai() -> Dict[str, Any]:
    return load_settings().get("ai", {})


def get_update() -> Dict[str, Any]:
    return load_settings().get("update", {})


def ai_ready(ai: Dict[str, Any] | None = None) -> Dict[str, Any]:
    ai = ai or get_ai()
    provider = ai.get("provider", "local")
    info = PROVIDERS.get(provider, PROVIDERS["custom"])
    if not ai.get("enabled", True) or provider == "local":
        return {"ready": False, "reason": "当前使用本地规则引擎"}
    if not ai.get("baseUrl") or not ai.get("model"):
        return {"ready": False, "reason": "请填写 API 地址与模型名称"}
    if info.get("needsKey") and not ai.get("apiKey") and provider != "ollama":
        return {"ready": False, "reason": "请填写 API Key"}
    return {"ready": True, "reason": f"已配置 {info.get('name', provider)}"}


def _http_json(url: str, payload: Dict[str, Any], headers: Dict[str, str], timeout: float = 45.0) -> Dict[str, Any]:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST", headers={"Content-Type": "application/json", **headers})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", "replace")[:400]
        raise RuntimeError(f"API 错误 {exc.code}: {body}") from exc


def call_ai(prompt: str, state_summary: str = "", ai: Dict[str, Any] | None = None) -> str:
    ai = ai or get_ai()
    ready = ai_ready(ai)
    if not ready["ready"]:
        raise RuntimeError(ready["reason"])
    provider = ai.get("provider", "local")
    info = PROVIDERS.get(provider, PROVIDERS["custom"])
    protocol = ai.get("protocol", info.get("protocol", "openai")) if provider == "custom" else info.get("protocol", "openai")
    base = str(ai.get("baseUrl", "")).rstrip("/")
    model = str(ai.get("model", "")).strip()
    key = str(ai.get("apiKey", "")).strip()
    system = "你是电流星实验室的电子电路教学助手。请用中文准确简洁地分析电路并给出改进建议。"
    user = f"{prompt}\n\n当前电路：\n{state_summary}" if state_summary else prompt
    if protocol == "openai":
        endpoint = base if base.endswith("/chat/completions") else base + "/chat/completions"
        headers = {"Authorization": f"Bearer {key}"} if key else {}
        data = _http_json(endpoint, {
            "model": model, "temperature": float(ai.get("temperature", 0.3)),
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "max_tokens": 1200,
        }, headers)
        choices = data.get("choices") or []
        if not choices:
            raise RuntimeError("API 返回中没有文本内容")
        msg = choices[0].get("message") or {}
        return str(msg.get("content") or choices[0].get("text") or "").strip()
    if protocol == "anthropic":
        endpoint = base if base.endswith("/messages") else base + "/messages"
        data = _http_json(endpoint, {
            "model": model, "max_tokens": 1200, "temperature": float(ai.get("temperature", 0.3)),
            "system": system, "messages": [{"role": "user", "content": user}],
        }, {"x-api-key": key, "anthropic-version": "2023-06-01"})
        return "\n".join(str(x.get("text", "")) for x in data.get("content", [])).strip()
    if protocol == "gemini":
        endpoint = f"{base}/models/{model}:generateContent?key={key}"
        data = _http_json(endpoint, {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": user}]}],
            "generationConfig": {"temperature": float(ai.get("temperature", 0.3)), "maxOutputTokens": 1200},
        }, {})
        cands = data.get("candidates") or []
        parts = (((cands[0] if cands else {}).get("content") or {}).get("parts") or [])
        return "\n".join(str(x.get("text", "")) for x in parts).strip()
    raise RuntimeError(f"不支持的接口协议: {protocol}")


# ---------------------------------------------------------------- updater
def version_tuple(v: str) -> List[int]:
    out = []
    for x in str(v).replace("-", ".").split("."):
        try:
            out.append(int(x))
        except ValueError:
            out.append(0)
    return out


def update_server() -> str:
    return str(get_update().get("serverUrl") or DEFAULT_UPDATE_SERVER).rstrip("/")


def fetch_manifest(server: str | None = None, timeout: float = 10.0) -> Dict[str, Any]:
    server = (server or update_server()).rstrip("/")
    req = urllib.request.Request(f"{server}/manifest.json", headers={"User-Agent": "CurrentStarLab-Python", "Cache-Control": "no-store"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = json.loads(r.read().decode("utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("versions"), list):
        raise RuntimeError("manifest.json 格式无效")
    return data


def latest_version(manifest: Dict[str, Any]) -> Dict[str, Any] | None:
    versions = manifest.get("versions") or []
    if not versions:
        return None
    latest = manifest.get("latest")
    for v in versions:
        if v.get("version") == latest:
            return v
    return sorted(versions, key=lambda v: version_tuple(v.get("version", "0")), reverse=True)[0]


def check_update(server: str | None = None) -> Dict[str, Any]:
    manifest = fetch_manifest(server)
    latest = latest_version(manifest) or {}
    cur = APP_VERSION
    has_update = bool(latest and tuple(version_tuple(latest.get("version", "0"))) > tuple(version_tuple(cur)))
    return {"manifest": manifest, "latest": latest, "current": cur, "hasUpdate": has_update}


def apply_python_version(version: str, dest_root: Path | None = None) -> Path:
    """Download a version's Python wheel and extract it as a runnable app dir."""
    import zipfile

    manifest = fetch_manifest()
    entry = next((v for v in manifest.get("versions", []) if v.get("version") == version), None)
    if not entry:
        raise RuntimeError(f"未找到版本 {version}")
    plat = (entry.get("platforms") or {}).get("python")
    if not plat or not plat.get("url"):
        raise RuntimeError("该版本没有 Python 包")
    server = update_server()
    url = plat["url"] if str(plat["url"]).startswith("http") else server + "/" + str(plat["url"]).lstrip("/")
    dest_root = dest_root or (Path.home() / ".local" / "share" / "currentstar-lab" / "versions")
    target = dest_root / version
    target.mkdir(parents=True, exist_ok=True)
    wheel = target / "package.whl"
    req = urllib.request.Request(url, headers={"User-Agent": "CurrentStarLab-Python"})
    with urllib.request.urlopen(req, timeout=60) as r:
        wheel.write_bytes(r.read())
    with zipfile.ZipFile(wheel) as zf:
        zf.extractall(target / "app")
    return target / "app"
