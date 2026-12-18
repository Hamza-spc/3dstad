FROM node:24-bookworm-slim AS ui
WORKDIR /app/website
COPY website/package*.json website/.npmrc ./
COPY website/vendor ./vendor
RUN npm ci --include=dev --no-fund --no-audit
COPY website/ ./
RUN node scripts/spring-build.mjs

FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app/backend
COPY backend/pom.xml ./
COPY backend/src ./src
COPY --from=ui /app/backend/target/ui ./target/ui
COPY website/public/venues/*-layout.json ../website/public/venues/
COPY website/lib/morocco.json ../website/lib/morocco.json
RUN mvn -B -ntp package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/backend/target/tifo-1.0.0.jar app.jar
RUN install -d -m 0700 -o 10001 -g 10001 /app/.data
USER 10001
ENV BIND_ADDRESS=0.0.0.0
EXPOSE 8080
ENTRYPOINT ["java","-XX:MaxRAMPercentage=55","-jar","app.jar"]
