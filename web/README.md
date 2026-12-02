# CT Studio

Giao diện demo cục bộ cho thư mục kết quả huấn luyện COVIDx CT-3A. Backend mở gói `COVIDx_CT3A/runs/v1/comparison/full/web_model.zip` và đối chiếu với `selection.json`.

## Chạy trên Windows

Từ thư mục gốc của dự án, chạy `python web/app.py` nếu các thư viện đã được cài. Khi thiết lập trên máy mới, dùng Python 3.12 hoặc 3.13 và chạy trong PowerShell:

```powershell
python -m venv web/.venv
web/.venv/Scripts/python.exe -m pip install -r web/requirements.txt
web/.venv/Scripts/python.exe -m pip install torch==2.15.0 --index-url https://download.pytorch.org/whl/cpu
web/.venv/Scripts/python.exe web/app.py
```

Mở <http://127.0.0.1:8000>. Chọn hoặc kéo thả một hoặc nhiều ảnh, hoặc bấm **Thêm ảnh mẫu** để lấy ngẫu nhiên một ảnh COVIDx CT-3A. Dùng bộ lọc **Khác nhãn ảnh mẫu** để tìm các ảnh mẫu có dự đoán khác nhãn bộ dữ liệu.

Bấm **Phân tích ảnh** hoặc **Phân tích tất cả**, rồi chọn từng dòng để xem kết quả riêng. Danh sách có tổng hợp theo nhãn dự đoán, bộ lọc và nút **Tải CSV** cho tất cả ảnh đã xử lý, gồm cả ảnh lỗi. Ứng dụng phân tích lần lượt, nhận PNG/JPEG tối đa 10 MB mỗi ảnh và xử lý trong bộ nhớ.

Mở **Đánh giá mô hình** để xem kết quả validation và test của bảy mô hình, ma trận nhầm lẫn và chỉ số từng lớp của mô hình demo.

## Diễn giải kết quả

Mô hình trả điểm cho ba lớp trong bộ dữ liệu. Backend tái tạo tiền xử lý khi train bằng resize bicubic cạnh ngắn 256 pixel, crop giữa 224 pixel và chuẩn hóa ImageNet. Bản đồ sử dụng phương pháp occlusion, che mờ từng ô của ảnh đã crop rồi đo mức giảm điểm của lớp dự đoán. Màu càng rõ thì khi che mờ vùng đó, điểm mô hình giảm càng nhiều. Điểm của mô hình và bản đồ phục vụ demo học tập. Việc đánh giá dấu hiệu y khoa cần bác sĩ.

[COVIDx CT-3A](https://www.kaggle.com/datasets/hgunraj/covidxct) · [TorchVision EfficientNet-B0](https://docs.pytorch.org/vision/main/models/generated/torchvision.models.efficientnet_b0.html) · [Occlusion](https://captum.ai/api/occlusion.html)
