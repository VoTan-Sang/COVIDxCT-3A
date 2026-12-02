# COVIDxCT-3A · CT Studio

CT Studio là ứng dụng demo phân loại lát cắt CT ngực theo ba nhãn Bình thường, Viêm phổi và COVID-19. Kho này gồm mã nguồn web, notebook huấn luyện bảy mô hình và gói dữ liệu cần để chạy demo.

## Chạy demo trên Windows

1. Trên GitHub, chọn **Code → Download ZIP**, rồi giải nén toàn bộ.
2. Cài [Python 3.12 hoặc 3.13](https://www.python.org/downloads/windows/) và bật **Add Python to PATH** khi cài.
3. Mở `Chay_CT_Studio.cmd`. Lần đầu cần Internet để tải thư viện. Khi cửa sổ báo máy chủ đã chạy, mở [CT Studio](http://127.0.0.1:8000) trong trình duyệt.
4. Bấm **Thêm ảnh mẫu → Phân tích ảnh**. Mở **Đánh giá mô hình** để xem kết quả của bảy mô hình. Giữ cửa sổ máy chủ mở trong lúc dùng.

Repo đã có mô hình được chọn, ảnh mẫu và số liệu đánh giá. Chạy web bằng CPU, không cần huấn luyện lại hay đăng nhập Kaggle. Xem [hướng dẫn chạy bằng PowerShell](web/README.md) nếu muốn cài đặt và chạy từng bước.

## Huấn luyện lại và nguồn dữ liệu

Mở `Train_COVIDx_CT3A_Colab.ipynb` trong Colab để huấn luyện lại từ [COVIDx CT-3A của COVID-Net](https://www.kaggle.com/datasets/hgunraj/covidxct). Repo chỉ kèm 12 ảnh mẫu trích từ bộ dữ liệu để chạy demo. Các ảnh mẫu và nhãn đi kèm được phân phối theo [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Xem thêm [nguồn dữ liệu và ghi công của COVID-Net](https://github.com/haydengunraj/COVIDNet-CT/blob/master/docs/dataset.md#licenses-and-acknowledgements-for-the-datasets-used).
