# COVIDxCT-3A · CT Studio

CT Studio phân loại lát cắt CT ngực theo ba nhãn **Bình thường**, **Viêm phổi** và **COVID-19**. Ứng dụng hiển thị điểm của từng nhãn và bản đồ các vùng ảnh ảnh hưởng đến dự đoán.

## Dự án gồm những gì

- `web/` chứa giao diện và máy chủ FastAPI xử lý ảnh, dự đoán và tạo bản đồ.
- `Train_COVIDx_CT3A_Colab.ipynb` chứa quy trình chuẩn bị dữ liệu, huấn luyện, so sánh và chọn mô hình trong Colab.
- `COVIDx_CT3A/` chứa gói mô hình đã huấn luyện, 12 ảnh mẫu và số liệu đánh giá. Web dùng Histogram Gradient Boosting trên đặc trưng ảnh do EfficientNet-B0 trích xuất.

## Mở ứng dụng trên Windows

1. Tải dự án bằng **Code → Download ZIP** trên GitHub rồi giải nén toàn bộ.
2. Cài Python 3.12 hoặc 3.13 và bật **Add Python to PATH**. [Tải Python cho Windows](https://www.python.org/downloads/windows/)
3. Mở PowerShell tại thư mục dự án và làm theo [hướng dẫn cài thư viện và khởi động web](web/README.md#chạy-trên-windows). Web chạy bằng CPU với mô hình đi kèm, không cần huấn luyện lại hay đăng nhập Kaggle.
4. Giữ cửa sổ PowerShell mở trong khi sử dụng. [Mở CT Studio trong trình duyệt](http://127.0.0.1:8000)

## Sử dụng CT Studio

1. Trong tab **Phân tích ảnh**, chọn hoặc kéo thả một hay nhiều tệp PNG/JPEG, tối đa 10 MB mỗi ảnh. Bấm **Thêm ảnh mẫu** để thử ngay.
2. Bấm **Phân tích ảnh** hoặc **Phân tích tất cả**. Chọn một ảnh trong danh sách để xem nhãn dự đoán, điểm của ba lớp và thông báo nếu hai nhãn có điểm sát nhau.
3. Khi có bản đồ, bấm **Bản đồ** để xem vùng ảnh mà mô hình nhạy với việc làm mờ. Trên màn hình rộng, bấm **Đối chiếu** để xem ảnh CT và bản đồ cạnh nhau.
4. Dùng **Lọc danh sách** để tìm ảnh theo trạng thái hoặc kết quả. Bấm **Tải CSV** để tải kết quả của các ảnh đã xử lý.
5. Mở **Đánh giá mô hình** để xem bảng so sánh bảy mô hình trên validation và test, cùng ma trận nhầm lẫn và chỉ số từng lớp của mô hình demo.

## Huấn luyện lại và nguồn dữ liệu

Mở `Train_COVIDx_CT3A_Colab.ipynb` trong Colab để huấn luyện lại từ [COVIDx CT-3A của COVID-Net](https://www.kaggle.com/datasets/hgunraj/covidxct). Repo chỉ kèm 12 ảnh mẫu trích từ bộ dữ liệu để chạy demo. Các ảnh mẫu và nhãn đi kèm được phân phối theo [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Xem thêm [nguồn dữ liệu và ghi công của COVID-Net](https://github.com/haydengunraj/COVIDNet-CT/blob/master/docs/dataset.md#licenses-and-acknowledgements-for-the-datasets-used).
