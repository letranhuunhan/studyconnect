INSERT INTO departments (code, name) VALUES
('CNTT', 'Công nghệ thông tin'),
('TOAN', 'Toán - Tin học'),
('VL', 'Vật lý - Vật lý kỹ thuật'),
('HOA', 'Hóa học'),
('SH', 'Sinh học - Công nghệ sinh học'),
('DT', 'Điện tử - Viễn thông'),
('KHVL', 'Khoa học và Công nghệ Vật liệu'),
('MT', 'Môi trường')
ON CONFLICT (code) DO NOTHING;