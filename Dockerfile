FROM node:22-alpine
# Without git installing the npm packages fails
RUN apk add git
RUN mkdir /app
WORKDIR /app
COPY . /app
RUN npm install
RUN npm run build
ENV PORT=8080
EXPOSE 8080
ENTRYPOINT ["npm", "run", "prod-start"]
