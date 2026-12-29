FROM maven:3.9-eclipse-temurin-21 AS build

WORKDIR /workspace
COPY pom.xml .
COPY src ./src
RUN mvn -B -DskipTests clean package

FROM eclipse-temurin:21-jre

WORKDIR /app
COPY --from=build /workspace/target/kisanfarm.jar ./kisanfarm.jar
RUN mkdir -p /app/uploads && chown -R 10001:0 /app
USER 10001

EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/kisanfarm.jar"]
