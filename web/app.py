import logging
import sys
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool

WEB_DIR = Path(__file__).resolve().parent
if (WEB_DIR / ".runtime").is_dir():
    sys.path.append(str(WEB_DIR / ".runtime"))

from model import InvalidImage, analyze, evaluation_report, project_stats, select_sample


ASSETS = WEB_DIR / "static"
MAX_UPLOAD = 10 * 1024 * 1024
REVALIDATE = {"Cache-Control": "no-cache"}


class AppAssets(StaticFiles):
    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        response.headers.update(REVALIDATE)
        return response


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/static", AppAssets(directory=ASSETS), name="static")
logger = logging.getLogger(__name__)


@app.get("/")
def index():
    return FileResponse(ASSETS / "index.html", headers=REVALIDATE)


@app.get("/api/project")
def project():
    try:
        return project_stats()
    except (OSError, ValueError, KeyError) as error:
        logger.exception("Experiment data could not be loaded.")
        raise HTTPException(503, "Không đọc được kết quả thí nghiệm trong thư mục COVIDx_CT3A.") from error


@app.get("/api/evaluation")
def evaluation():
    try:
        return evaluation_report()
    except (OSError, ValueError, KeyError) as error:
        logger.exception("Evaluation reports could not be loaded.")
        raise HTTPException(503, "Không đọc được báo cáo đánh giá trong thư mục COVIDx_CT3A.") from error


@app.get("/api/sample")
def sample(shuffle: bool = False, previous: int | None = None,
           label: Literal["Normal", "Pneumonia", "COVID-19"] | None = None):
    try:
        index, image, reference = select_sample(shuffle, previous, label)
        headers = {"Cache-Control": "no-store", "X-Sample-Id": str(index)}
        if reference is not None:
            headers["X-Sample-Label"] = reference
        return Response(image, media_type="image/png", headers=headers)
    except (OSError, ValueError, IndexError, KeyError) as error:
        raise HTTPException(404, "Chưa có ảnh mẫu cho lựa chọn này. Hãy chọn nhãn khác hoặc thử ảnh bất kỳ.") from error


@app.post("/api/analyze")
async def predict(request: Request):
    payload = bytearray()
    async for chunk in request.stream():
        if len(payload) + len(chunk) > MAX_UPLOAD:
            raise HTTPException(413, "Dung lượng ảnh tối đa là 10 MB.")
        payload.extend(chunk)
    if not payload:
        raise HTTPException(400, "Hãy chọn một ảnh trước khi phân tích.")
    try:
        result = await run_in_threadpool(analyze, bytes(payload))
    except InvalidImage as error:
        raise HTTPException(400, str(error)) from error
    except (ImportError, OSError, ValueError, RuntimeError) as error:
        logger.exception("Model inference failed.")
        raise HTTPException(503, "Không thể chạy mô hình. Kiểm tra thư viện và log của ứng dụng.") from error
    return JSONResponse(result, headers={"Cache-Control": "no-store"})


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
