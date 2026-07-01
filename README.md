# 宠物领养平台

这是一个基于 `Vue 3 + Flask + SQLite` 的宠物领养平台示例项目。前端使用 Vue CDN，后端使用 Flask，数据库使用 Python 标准库自带的 SQLite。

<img width="1280" height="623" alt="4101b78c0fe9c5bd61b4ec2474dcde81_720" src="https://github.com/user-attachments/assets/3cfcb12a-1d73-47e7-a3b4-ea0fa89482f5" />


## 功能

- 浏览和筛选待领养宠物
- 查看平台统计数据
- 提交领养申请
- 提交志愿者申请
- 订阅开放领养动态

## 使用 Conda 创建环境

```powershell
conda create -n pet-adoption python=3.11
conda activate pet-adoption
cd D:\项目\宠物领养平台
pip install -r requirements.txt
```

## 启动项目

```powershell
python app.py
```

启动后访问：

```text
http://127.0.0.1:5000
```

第一次运行会自动创建 `pet_adoption.db` 并写入示例宠物数据。如果想恢复初始数据，可以删除 `pet_adoption.db` 后重新运行 `python app.py`。

## 技术选型

- 前端：Vue 3
- 后端：Flask
- 数据库：SQLite

## API 概览

- `GET /api/health`
- `GET /api/stats`
- `GET /api/pets`
- `GET /api/pets/<id>`
- `POST /api/adoptions`
- `POST /api/volunteers`
- `POST /api/subscriptions`
