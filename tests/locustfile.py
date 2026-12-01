from locust import HttpUser, SequentialTaskSet, TaskSet, constant_throughput, task
import random


class BrowseTests(TaskSet):

    @task(5)
    def health(self):
        self.client.get("/api/health")

    @task(5)
    def catalog_and_news(self):
        self.client.get("/api/state")

    @task(5)
    def nasa_gallery(self):
        self.client.get("/api/nasa")

    @task(5)
    def nasa_events(self):
        self.client.get("/api/nasa/events")

    @task(1)
    def archive_preview(self):
        self.client.get("/api/archive", params={"days": random.choice([30, 180, 365])})


class AdminFlow(SequentialTaskSet):

    @task(5)
    def metrics(self):
        self.client.get("/api/metrics")

    @task(5)
    def measure(self):
        self.client.post("/api/metrics")

    @task(5)
    def health(self):
        self.client.get("/api/health")

    @task(1)
    def archive_preview(self):
        self.client.get("/api/archive", params={"days": 365})


class WebsiteUser(HttpUser):
    wait_time = constant_throughput(2)
    tasks = [BrowseTests, AdminFlow]
