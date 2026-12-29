FROM node:22-alpine AS frontend-build

WORKDIR /workspace/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build -- --outDir ../src/main/resources/static

FROM maven:3.9-eclipse-temurin-21 AS build

WORKDIR /workspace
COPY pom.xml .
COPY src ./src
COPY --from=frontend-build /workspace/src/main/resources/static ./src/main/resources/static
RUN mvn -B -DskipTests clean package

FROM eclipse-temurin:21-jre

WORKDIR /app
COPY --from=build /workspace/target/kisanfarm.jar ./kisanfarm.jar
RUN mkdir -p /app/uploads && chown -R 10001:0 /app
USER 10001

EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/kisanfarm.jar"]
