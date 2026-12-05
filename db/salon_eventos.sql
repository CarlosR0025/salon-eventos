-- MySQL dump 10.13  Distrib 8.4.11, for Linux (x86_64)
--
-- Host: localhost    Database: salon_eventos
-- ------------------------------------------------------
-- Server version	8.4.11

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `asignaciones`
--

DROP TABLE IF EXISTS `asignaciones`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `asignaciones` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `caja_id` int NOT NULL,
  `fecha` date NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_usuario_fecha` (`user_id`,`fecha`),
  KEY `caja_id` (`caja_id`),
  CONSTRAINT `asignaciones_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`),
  CONSTRAINT `asignaciones_ibfk_2` FOREIGN KEY (`caja_id`) REFERENCES `cajas` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=46 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `asignaciones`
--

LOCK TABLES `asignaciones` WRITE;
/*!40000 ALTER TABLE `asignaciones` DISABLE KEYS */;
INSERT INTO `asignaciones` VALUES (3,2,1,'2026-10-21'),(4,2,1,'2026-10-22'),(6,2,1,'2026-11-03'),(8,5,1,'2026-11-03'),(9,5,1,'2026-11-04'),(11,2,1,'2026-11-04'),(12,2,1,'2026-11-05'),(13,2,1,'2026-11-09'),(14,5,2,'2026-11-17'),(15,5,2,'2026-11-18'),(16,2,3,'2026-11-19'),(17,5,2,'2026-11-19'),(20,5,3,'2026-11-20'),(23,2,1,'2026-11-20'),(25,2,2,'2026-11-23'),(30,5,2,'2026-11-23'),(36,2,1,'2026-11-24'),(37,2,3,'2026-11-26'),(38,2,2,'2026-11-30'),(39,5,2,'2026-11-30'),(40,5,2,'2026-12-01'),(41,2,3,'2026-12-01'),(42,2,1,'2026-12-04'),(43,5,3,'2026-12-04'),(44,7,2,'2026-12-04');
/*!40000 ALTER TABLE `asignaciones` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `cajas`
--

DROP TABLE IF EXISTS `cajas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `cajas` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(50) NOT NULL,
  `activa` tinyint NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `cajas`
--

LOCK TABLES `cajas` WRITE;
/*!40000 ALTER TABLE `cajas` DISABLE KEYS */;
INSERT INTO `cajas` VALUES (1,'Restaurante',1),(2,'Salón de fiestas',1),(3,'Inflables',1);
/*!40000 ALTER TABLE `cajas` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `cambios_inflable`
--

DROP TABLE IF EXISTS `cambios_inflable`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `cambios_inflable` (
  `id` int NOT NULL AUTO_INCREMENT,
  `renta_inflable_id` int DEFAULT NULL,
  `reserva_salon_id` int DEFAULT NULL,
  `inflable_anterior_id` int NOT NULL,
  `inflable_nuevo_id` int DEFAULT NULL,
  `fecha` date NOT NULL,
  `motivo` varchar(100) NOT NULL DEFAULT 'Baja del inflable',
  `user_id` int NOT NULL,
  `avisado` tinyint(1) NOT NULL DEFAULT '0',
  `avisado_en` datetime DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `renta_inflable_id` (`renta_inflable_id`),
  KEY `reserva_salon_id` (`reserva_salon_id`),
  KEY `inflable_anterior_id` (`inflable_anterior_id`),
  KEY `inflable_nuevo_id` (`inflable_nuevo_id`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `cambios_inflable_ibfk_1` FOREIGN KEY (`renta_inflable_id`) REFERENCES `rentas_inflable` (`id`),
  CONSTRAINT `cambios_inflable_ibfk_2` FOREIGN KEY (`reserva_salon_id`) REFERENCES `reservas_salon` (`id`),
  CONSTRAINT `cambios_inflable_ibfk_3` FOREIGN KEY (`inflable_anterior_id`) REFERENCES `inflables` (`id`),
  CONSTRAINT `cambios_inflable_ibfk_4` FOREIGN KEY (`inflable_nuevo_id`) REFERENCES `inflables` (`id`),
  CONSTRAINT `cambios_inflable_ibfk_5` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`),
  CONSTRAINT `cambios_inflable_chk_1` CHECK (((`renta_inflable_id` is null) <> (`reserva_salon_id` is null)))
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `cambios_inflable`
--

LOCK TABLES `cambios_inflable` WRITE;
/*!40000 ALTER TABLE `cambios_inflable` DISABLE KEYS */;
INSERT INTO `cambios_inflable` VALUES (1,6,NULL,3,NULL,'2026-12-02','Baja del inflable',1,0,NULL,'2026-12-01 20:02:15'),(2,6,NULL,1,6,'2026-12-02','Baja del inflable',1,1,'2026-12-01 20:37:46','2026-12-01 20:37:36'),(3,6,NULL,6,1,'2026-12-02','Baja del inflable',1,0,NULL,'2026-12-01 20:38:18'),(4,NULL,13,1,3,'2026-12-05','Baja del inflable',1,1,'2026-12-03 17:56:30','2026-12-01 20:54:27'),(5,NULL,14,1,3,'2026-12-08','Baja del inflable',1,1,'2026-12-03 17:56:32','2026-12-01 20:54:27'),(6,NULL,13,3,4,'2026-12-05','Baja del inflable',1,1,'2026-12-03 18:05:08','2026-12-03 18:03:34'),(7,NULL,14,3,5,'2026-12-08','Baja del inflable',1,1,'2026-12-03 18:05:13','2026-12-03 18:03:34');
/*!40000 ALTER TABLE `cambios_inflable` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `categorias`
--

DROP TABLE IF EXISTS `categorias`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `categorias` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(60) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `categorias`
--

LOCK TABLES `categorias` WRITE;
/*!40000 ALTER TABLE `categorias` DISABLE KEYS */;
INSERT INTO `categorias` VALUES (4,'Alitas'),(1,'Bebidas'),(6,'Boneless'),(3,'Hamburguesas'),(2,'Pizza\'s'),(5,'Refrescos');
/*!40000 ALTER TABLE `categorias` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `clientes`
--

DROP TABLE IF EXISTS `clientes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `clientes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `telefono` varchar(20) DEFAULT NULL,
  `email` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=15 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `clientes`
--

LOCK TABLES `clientes` WRITE;
/*!40000 ALTER TABLE `clientes` DISABLE KEYS */;
INSERT INTO `clientes` VALUES (1,'Ximena Lopez','44243152162','xime@gg.com'),(2,'Valen Bryce','44526152','VB@gear.com'),(3,'Benjamine Carmine','1442462152','BC@gear.com'),(4,'Jesus Juarez','1234321',NULL),(5,'Juan Alvarez','2423344155',NULL),(6,'Belinda Perez','1442462152',NULL),(7,'Juan Alvarez','1442462152',NULL),(8,'Jesus Juarez','2423344155',NULL),(9,'Belinda Perez','44243152162',NULL),(10,'Jesus Juarez','44243152162',NULL),(11,'Benjamine Carmine','44243152162',NULL),(12,'Ximena Lopez','2423344155',NULL),(13,'Juan Alvarez','44243152162',NULL),(14,'Jesus Juarez','1442462152',NULL);
/*!40000 ALTER TABLE `clientes` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `estados_garantia`
--

DROP TABLE IF EXISTS `estados_garantia`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `estados_garantia` (
  `id` tinyint NOT NULL AUTO_INCREMENT,
  `nombre` varchar(30) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `estados_garantia`
--

LOCK TABLES `estados_garantia` WRITE;
/*!40000 ALTER TABLE `estados_garantia` DISABLE KEYS */;
INSERT INTO `estados_garantia` VALUES (2,'Devuelta'),(1,'Pendiente'),(3,'Retenida');
/*!40000 ALTER TABLE `estados_garantia` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `estados_pedido`
--

DROP TABLE IF EXISTS `estados_pedido`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `estados_pedido` (
  `id` tinyint NOT NULL AUTO_INCREMENT,
  `nombre` varchar(30) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `estados_pedido`
--

LOCK TABLES `estados_pedido` WRITE;
/*!40000 ALTER TABLE `estados_pedido` DISABLE KEYS */;
INSERT INTO `estados_pedido` VALUES (4,'Cancelado'),(2,'En preparación'),(3,'Entregado'),(1,'Pendiente');
/*!40000 ALTER TABLE `estados_pedido` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `estados_recurso`
--

DROP TABLE IF EXISTS `estados_recurso`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `estados_recurso` (
  `id` tinyint NOT NULL AUTO_INCREMENT,
  `nombre` varchar(30) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `estados_recurso`
--

LOCK TABLES `estados_recurso` WRITE;
/*!40000 ALTER TABLE `estados_recurso` DISABLE KEYS */;
INSERT INTO `estados_recurso` VALUES (3,'Baja'),(1,'Disponible'),(2,'En limpieza');
/*!40000 ALTER TABLE `estados_recurso` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `estados_reserva`
--

DROP TABLE IF EXISTS `estados_reserva`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `estados_reserva` (
  `id` tinyint NOT NULL AUTO_INCREMENT,
  `nombre` varchar(30) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `estados_reserva`
--

LOCK TABLES `estados_reserva` WRITE;
/*!40000 ALTER TABLE `estados_reserva` DISABLE KEYS */;
INSERT INTO `estados_reserva` VALUES (4,'Cancelada'),(2,'En curso'),(3,'Finalizada'),(1,'Reservada');
/*!40000 ALTER TABLE `estados_reserva` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `garantias`
--

DROP TABLE IF EXISTS `garantias`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `garantias` (
  `id` int NOT NULL AUTO_INCREMENT,
  `monto` decimal(10,2) NOT NULL,
  `estado_garantia_id` tinyint NOT NULL DEFAULT '1',
  `observaciones` varchar(255) DEFAULT NULL,
  `creada_en` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `resuelta_en` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `estado_garantia_id` (`estado_garantia_id`),
  CONSTRAINT `garantias_ibfk_1` FOREIGN KEY (`estado_garantia_id`) REFERENCES `estados_garantia` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `garantias`
--

LOCK TABLES `garantias` WRITE;
/*!40000 ALTER TABLE `garantias` DISABLE KEYS */;
INSERT INTO `garantias` VALUES (1,500.00,2,'Reserva cancelada','2026-11-17 18:51:08','2026-11-18 17:28:39'),(2,500.00,2,'Reserva cancelada: El cliente cambio de fecha','2026-11-18 17:18:35','2026-11-18 17:20:39'),(3,500.00,2,'Reserva cancelada: El cliente cambio de fecha','2026-11-18 17:22:27','2026-11-18 17:25:39'),(4,500.00,2,'Limpio y listo para volver a operar','2026-11-18 17:52:49','2026-11-23 19:46:26'),(5,500.00,3,'Castillo: sin revisión registrada','2026-11-19 18:24:08','2026-12-04 20:06:56'),(6,500.00,3,'Castillo: sin revisión registrada','2026-11-20 18:12:10','2026-12-04 20:06:59'),(7,500.00,2,'Salon Kalona: en buen estado (Se regreso en buen estado). Castillo: sin revisión registrada','2026-11-23 08:25:59','2026-12-04 20:05:29'),(8,500.00,2,'Salon Kalona: en buen estado','2026-12-01 09:27:49','2026-12-04 20:05:33');
/*!40000 ALTER TABLE `garantias` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `inflable_imagenes`
--

DROP TABLE IF EXISTS `inflable_imagenes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `inflable_imagenes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `inflable_id` int NOT NULL,
  `url` varchar(255) NOT NULL,
  `orden` tinyint NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  KEY `inflable_id` (`inflable_id`),
  CONSTRAINT `inflable_imagenes_ibfk_1` FOREIGN KEY (`inflable_id`) REFERENCES `inflables` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `inflable_imagenes`
--

LOCK TABLES `inflable_imagenes` WRITE;
/*!40000 ALTER TABLE `inflable_imagenes` DISABLE KEYS */;
INSERT INTO `inflable_imagenes` VALUES (1,1,'/uploads/inflables/79d03c223e132aa8f5da1ddd.jpg',1),(2,2,'/uploads/inflables/9aa94d6e83fa03547ed33aba.jpg',1),(3,3,'/uploads/inflables/ae0127562b465ea305011ce7.jpg',1),(4,4,'/uploads/inflables/0977f219863f13534c68c63f.webp',1),(5,5,'/uploads/inflables/5eccc0c4f19fcc427dcb284e.webp',1),(6,6,'/uploads/inflables/062edd29cb80738a6d3ed28d.webp',1),(7,7,'/uploads/inflables/ec3230758cbdf06ed4a69196.webp',1);
/*!40000 ALTER TABLE `inflable_imagenes` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `inflables`
--

DROP TABLE IF EXISTS `inflables`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `inflables` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(80) NOT NULL,
  `descripcion` varchar(255) DEFAULT NULL,
  `largo_m` decimal(5,2) DEFAULT NULL,
  `ancho_m` decimal(5,2) DEFAULT NULL,
  `alto_m` decimal(5,2) DEFAULT NULL,
  `precio_dia` decimal(10,2) NOT NULL,
  `estado_id` tinyint NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`),
  KEY `estado_id` (`estado_id`),
  CONSTRAINT `inflables_ibfk_1` FOREIGN KEY (`estado_id`) REFERENCES `estados_recurso` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `inflables`
--

LOCK TABLES `inflables` WRITE;
/*!40000 ALTER TABLE `inflables` DISABLE KEYS */;
INSERT INTO `inflables` VALUES (1,'Castillo','Alberca de pelotas y resbaladilla',10.00,10.50,4.00,1400.00,1),(2,'Orca Fugaz','Acuatico',5.00,6.00,4.00,1700.00,2),(3,'The palace','Dos pisos',7.00,8.50,9.00,2200.00,3),(4,'The champions','Brincolin con sacos de boxeo y tematica de ring',4.50,3.00,2.50,2000.00,1),(5,'Gamer Zone','Estilo gamer extravagante',3.00,4.00,3.00,3000.00,1),(6,'Dragon´s','Brincolin con tematica de dragones',2.00,2.20,2.00,1200.00,1),(7,'The Ocean','Piscina y temática acuática',5.00,4.00,3.00,3000.00,1);
/*!40000 ALTER TABLE `inflables` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `ingredientes`
--

DROP TABLE IF EXISTS `ingredientes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `ingredientes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(80) NOT NULL,
  `precio_extra` decimal(10,2) NOT NULL DEFAULT '0.00',
  `activo` tinyint NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB AUTO_INCREMENT=16 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `ingredientes`
--

LOCK TABLES `ingredientes` WRITE;
/*!40000 ALTER TABLE `ingredientes` DISABLE KEYS */;
INSERT INTO `ingredientes` VALUES (1,'Crema batida',10.00,1),(2,'Queso',0.00,1),(3,'Masa',0.00,1),(4,'Pepperoni',0.00,1),(5,'Aceitunas',0.00,1),(6,'Salchicha',0.00,1),(7,'Tocino',15.00,1),(8,'Jitomate',0.00,1),(9,'Cebolla',0.00,1),(10,'Pepinillos',10.00,1),(11,'Lechuga',0.00,1),(12,'Hielo',10.00,1),(13,'Aderezo Ranch',20.00,1),(14,'Piña',0.00,1),(15,'Jamon',0.00,1);
/*!40000 ALTER TABLE `ingredientes` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `limpiezas`
--

DROP TABLE IF EXISTS `limpiezas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `limpiezas` (
  `id` int NOT NULL AUTO_INCREMENT,
  `salon_id` int DEFAULT NULL,
  `inflable_id` int DEFAULT NULL,
  `reserva_salon_id` int DEFAULT NULL,
  `renta_inflable_id` int DEFAULT NULL,
  `enviada_en` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `limpiada_en` datetime DEFAULT NULL,
  `limpiada_por` int DEFAULT NULL,
  `observaciones` varchar(255) DEFAULT NULL,
  `disponible_desde` date DEFAULT NULL,
  `condicion` tinyint DEFAULT NULL COMMENT '1 = en buen estado, 2 = con daños',
  `reporte` varchar(255) DEFAULT NULL,
  `revisada_en` datetime DEFAULT NULL,
  `revisada_por` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_limpiezas_salon` (`salon_id`),
  KEY `fk_limpiezas_inflable` (`inflable_id`),
  KEY `fk_limpiezas_reserva` (`reserva_salon_id`),
  KEY `fk_limpiezas_renta` (`renta_inflable_id`),
  KEY `fk_limpiezas_usuario` (`limpiada_por`),
  CONSTRAINT `fk_limpiezas_inflable` FOREIGN KEY (`inflable_id`) REFERENCES `inflables` (`id`),
  CONSTRAINT `fk_limpiezas_renta` FOREIGN KEY (`renta_inflable_id`) REFERENCES `rentas_inflable` (`id`),
  CONSTRAINT `fk_limpiezas_reserva` FOREIGN KEY (`reserva_salon_id`) REFERENCES `reservas_salon` (`id`),
  CONSTRAINT `fk_limpiezas_salon` FOREIGN KEY (`salon_id`) REFERENCES `salones` (`id`),
  CONSTRAINT `fk_limpiezas_usuario` FOREIGN KEY (`limpiada_por`) REFERENCES `users` (`id`),
  CONSTRAINT `chk_limpiezas_recurso` CHECK ((((`salon_id` is not null) and (`inflable_id` is null)) or ((`salon_id` is null) and (`inflable_id` is not null))))
) ENGINE=InnoDB AUTO_INCREMENT=14 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `limpiezas`
--

LOCK TABLES `limpiezas` WRITE;
/*!40000 ALTER TABLE `limpiezas` DISABLE KEYS */;
INSERT INTO `limpiezas` VALUES (1,NULL,2,NULL,2,'2026-11-21 17:09:28','2026-11-21 17:11:53',1,'Limpio y listo para volver a operar',NULL,NULL,NULL,NULL,NULL),(2,1,NULL,9,NULL,'2026-11-21 17:09:30','2026-11-21 17:12:02',1,'Limpio y listo para volver a operar',NULL,NULL,NULL,NULL,NULL),(3,1,NULL,8,NULL,'2026-12-01 09:14:03','2026-12-01 20:05:19',1,NULL,'2026-11-24',NULL,NULL,NULL,NULL),(4,2,NULL,10,NULL,'2026-12-01 09:14:03','2026-12-04 19:48:04',6,NULL,'2026-12-04',1,'Se regreso en buen estado','2026-12-04 19:47:55',6),(5,NULL,1,10,NULL,'2026-12-01 09:14:03','2026-12-01 20:04:58',1,NULL,'2026-11-30',NULL,NULL,NULL,NULL),(6,NULL,2,NULL,4,'2026-12-01 09:14:03','2026-12-01 20:05:09',1,NULL,'2026-11-27',NULL,NULL,NULL,NULL),(7,NULL,1,11,NULL,'2026-12-01 20:04:58','2026-12-01 20:05:17',1,NULL,'2026-11-30',NULL,NULL,NULL,NULL),(8,NULL,1,NULL,1,'2026-12-01 20:05:17','2026-12-01 20:05:21',1,NULL,'2026-11-30',NULL,NULL,NULL,NULL),(9,NULL,1,NULL,3,'2026-12-01 20:05:21','2026-12-01 20:05:25',1,NULL,'2026-11-30',NULL,NULL,NULL,NULL),(10,NULL,1,NULL,5,'2026-12-01 20:05:25','2026-12-01 20:05:29',1,NULL,'2026-11-30',NULL,NULL,NULL,NULL),(11,NULL,2,NULL,6,'2026-12-03 17:47:07',NULL,NULL,NULL,'2026-12-05',2,'Esta Roto','2026-12-04 19:48:15',6),(12,2,NULL,11,NULL,'2026-12-04 19:48:04','2026-12-04 19:48:35',6,NULL,'2026-12-04',1,NULL,'2026-12-04 19:48:33',6),(13,2,NULL,12,NULL,'2026-12-04 19:48:35','2026-12-04 19:48:40',6,NULL,'2026-12-04',1,NULL,'2026-12-04 19:48:39',6);
/*!40000 ALTER TABLE `limpiezas` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `mesas`
--

DROP TABLE IF EXISTS `mesas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `mesas` (
  `id` int NOT NULL AUTO_INCREMENT,
  `numero` int NOT NULL,
  `activa` tinyint NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `numero` (`numero`)
) ENGINE=InnoDB AUTO_INCREMENT=11 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `mesas`
--

LOCK TABLES `mesas` WRITE;
/*!40000 ALTER TABLE `mesas` DISABLE KEYS */;
INSERT INTO `mesas` VALUES (1,1,1),(2,2,1),(3,3,1),(4,4,1),(5,5,1),(6,6,1),(7,7,1),(8,8,1),(9,9,1),(10,10,1);
/*!40000 ALTER TABLE `mesas` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `metodos_pago`
--

DROP TABLE IF EXISTS `metodos_pago`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `metodos_pago` (
  `id` tinyint NOT NULL AUTO_INCREMENT,
  `nombre` varchar(30) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `metodos_pago`
--

LOCK TABLES `metodos_pago` WRITE;
/*!40000 ALTER TABLE `metodos_pago` DISABLE KEYS */;
INSERT INTO `metodos_pago` VALUES (1,'Efectivo'),(3,'Tarjeta'),(2,'Transferencia');
/*!40000 ALTER TABLE `metodos_pago` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `movimientos_caja`
--

DROP TABLE IF EXISTS `movimientos_caja`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `movimientos_caja` (
  `id` int NOT NULL AUTO_INCREMENT,
  `sesion_caja_id` int NOT NULL,
  `tipo_movimiento_id` tinyint NOT NULL,
  `metodo_pago_id` tinyint NOT NULL,
  `monto` decimal(10,2) NOT NULL,
  `descripcion` varchar(255) DEFAULT NULL,
  `pedido_id` int DEFAULT NULL,
  `reserva_salon_id` int DEFAULT NULL,
  `renta_inflable_id` int DEFAULT NULL,
  `garantia_id` int DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sesion` (`sesion_caja_id`),
  KEY `tipo_movimiento_id` (`tipo_movimiento_id`),
  KEY `metodo_pago_id` (`metodo_pago_id`),
  KEY `pedido_id` (`pedido_id`),
  KEY `reserva_salon_id` (`reserva_salon_id`),
  KEY `renta_inflable_id` (`renta_inflable_id`),
  KEY `garantia_id` (`garantia_id`),
  CONSTRAINT `movimientos_caja_ibfk_1` FOREIGN KEY (`sesion_caja_id`) REFERENCES `sesiones_caja` (`id`),
  CONSTRAINT `movimientos_caja_ibfk_2` FOREIGN KEY (`tipo_movimiento_id`) REFERENCES `tipos_movimiento` (`id`),
  CONSTRAINT `movimientos_caja_ibfk_3` FOREIGN KEY (`metodo_pago_id`) REFERENCES `metodos_pago` (`id`),
  CONSTRAINT `movimientos_caja_ibfk_4` FOREIGN KEY (`pedido_id`) REFERENCES `pedidos` (`id`),
  CONSTRAINT `movimientos_caja_ibfk_5` FOREIGN KEY (`reserva_salon_id`) REFERENCES `reservas_salon` (`id`),
  CONSTRAINT `movimientos_caja_ibfk_6` FOREIGN KEY (`renta_inflable_id`) REFERENCES `rentas_inflable` (`id`),
  CONSTRAINT `movimientos_caja_ibfk_7` FOREIGN KEY (`garantia_id`) REFERENCES `garantias` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=52 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `movimientos_caja`
--

LOCK TABLES `movimientos_caja` WRITE;
/*!40000 ALTER TABLE `movimientos_caja` DISABLE KEYS */;
INSERT INTO `movimientos_caja` VALUES (1,2,1,1,110.00,'Cobro del pedido #1',1,NULL,NULL,NULL,'2026-11-04 18:00:33'),(2,2,1,1,110.00,'Cobro del pedido #2',2,NULL,NULL,NULL,'2026-11-04 18:00:33'),(3,2,1,1,185.00,'Cobro del pedido #4',4,NULL,NULL,NULL,'2026-11-04 18:00:33'),(4,2,1,1,170.00,'Cobro del pedido #5',5,NULL,NULL,NULL,'2026-11-04 18:00:33'),(5,2,1,1,110.00,'Cobro del pedido #6',6,NULL,NULL,NULL,'2026-11-04 18:00:33'),(6,2,1,2,60.00,'Cobro del pedido #3',3,NULL,NULL,NULL,'2026-11-04 18:00:41'),(7,2,1,2,125.00,'Cobro del pedido #7',7,NULL,NULL,NULL,'2026-11-04 18:00:41'),(8,2,1,1,60.00,'Cobro del pedido #9',9,NULL,NULL,NULL,'2026-11-04 18:41:26'),(9,3,1,1,60.00,'Cobro del pedido #10',10,NULL,NULL,NULL,'2026-11-04 18:55:13'),(10,4,1,1,60.00,'Cobro del pedido #11',11,NULL,NULL,NULL,'2026-11-04 19:08:18'),(11,4,1,1,60.00,'Cobro del pedido #12',12,NULL,NULL,NULL,'2026-11-04 19:08:34'),(12,4,1,1,60.00,'Cobro del pedido #13',13,NULL,NULL,NULL,'2026-11-04 19:08:41'),(13,5,1,1,125.00,'Cobro del pedido #14',14,NULL,NULL,NULL,'2026-11-05 10:32:48'),(14,5,1,1,60.00,'Cobro del pedido #16',16,NULL,NULL,NULL,'2026-11-05 10:32:48'),(15,5,1,1,185.00,'Cobro del pedido #15',15,NULL,NULL,NULL,'2026-11-05 10:32:57'),(16,5,1,1,185.00,'Cobro del pedido #17',17,NULL,NULL,NULL,'2026-11-09 10:35:09'),(17,5,1,1,60.00,'Cobro del pedido #18',18,NULL,NULL,NULL,'2026-11-09 10:35:09'),(18,6,1,1,1500.00,'Pago de renta de salón · reserva #3',NULL,3,NULL,NULL,'2026-11-17 18:37:33'),(19,7,2,1,500.00,'Garantía de la reserva #3',NULL,3,NULL,1,'2026-11-17 18:51:08'),(20,7,2,2,500.00,'Garantía de la reserva #4',NULL,4,NULL,2,'2026-11-18 17:18:35'),(21,7,1,1,3200.00,'Pago de renta de salón · reserva #4',NULL,4,NULL,NULL,'2026-11-18 17:19:14'),(22,7,4,1,3200.00,'Reembolso por cancelación de la reserva #4: El cliente cambio de fecha',NULL,4,NULL,NULL,'2026-11-18 17:20:39'),(23,7,5,2,500.00,'Devolución de la garantía por cancelación de la reserva #4: El cliente cambio de fecha',NULL,4,NULL,2,'2026-11-18 17:20:39'),(24,7,2,3,500.00,'Garantía de la reserva #2',NULL,2,NULL,3,'2026-11-18 17:22:27'),(25,7,5,3,500.00,'Devolución de la garantía por cancelación de la reserva #2: El cliente cambio de fecha',NULL,2,NULL,3,'2026-11-18 17:25:39'),(26,7,1,1,1700.00,'Pago de renta de salón · reserva #3',NULL,3,NULL,NULL,'2026-11-18 17:26:56'),(27,7,4,1,1500.00,'Reembolso por cancelación de la reserva #3',NULL,3,NULL,NULL,'2026-11-18 17:28:39'),(28,7,5,1,500.00,'Devolución de la garantía por cancelación de la reserva #3',NULL,3,NULL,1,'2026-11-18 17:28:39'),(29,7,1,1,1500.00,'Pago de renta de salón · reserva #8',NULL,8,NULL,NULL,'2026-11-18 17:52:28'),(30,7,2,3,500.00,'Garantía de la reserva #8',NULL,8,NULL,4,'2026-11-18 17:52:49'),(31,7,1,1,1500.00,'Pago de renta de salón · reserva #9',NULL,9,NULL,NULL,'2026-11-18 17:55:00'),(32,8,2,1,500.00,'Garantía de la renta de inflable #1',NULL,NULL,1,5,'2026-11-19 18:24:08'),(33,8,1,2,2200.00,'Pago de renta de inflable · renta #1',NULL,NULL,1,NULL,'2026-11-19 18:24:18'),(34,8,4,2,800.00,'Diferencia por cambio de inflable · renta #1',NULL,NULL,1,NULL,'2026-11-19 18:46:23'),(35,5,1,2,170.00,'Cobro del pedido #19',19,NULL,NULL,NULL,'2026-11-20 17:54:22'),(36,9,1,2,1400.00,'Pago de renta de inflable · renta #3',NULL,NULL,3,NULL,'2026-11-20 18:12:05'),(37,9,2,1,500.00,'Garantía de la renta de inflable #3',NULL,NULL,3,6,'2026-11-20 18:12:10'),(38,9,6,1,500.00,'Se cargo gasolina de la camioneta transportista',NULL,NULL,NULL,NULL,'2026-11-20 18:13:43'),(39,9,3,1,200.00,'Prestamo pagado de Ximena (empleada, gasto personal)',NULL,NULL,NULL,NULL,'2026-11-20 18:14:38'),(40,7,2,1,500.00,'Garantía de la reserva #10',NULL,10,NULL,7,'2026-11-23 08:25:59'),(41,7,1,2,12250.00,'Pago de renta de salón · reserva #11',NULL,11,NULL,NULL,'2026-11-23 19:43:59'),(42,7,5,3,500.00,'Devolución de la garantía de la reserva #8',NULL,8,NULL,4,'2026-11-23 19:46:26'),(43,11,1,1,40.00,'Cobro del pedido #20',20,NULL,NULL,NULL,'2026-11-24 20:00:24'),(44,11,1,1,134.97,'Cobro del pedido #21',21,NULL,NULL,NULL,'2026-11-24 20:10:15'),(45,11,1,1,110.00,'Cobro del pedido #22',22,NULL,NULL,NULL,'2026-11-24 20:10:15'),(46,11,1,1,40.00,'Cobro del pedido #23',23,NULL,NULL,NULL,'2026-11-24 20:12:24'),(47,11,1,1,80.00,'Cobro del pedido #24',24,NULL,NULL,NULL,'2026-11-24 20:12:24'),(48,7,1,2,15560.00,'Pago de renta de salón · reserva #12',NULL,12,NULL,NULL,'2026-11-30 18:59:59'),(49,7,2,1,500.00,'Garantía de la reserva #12',NULL,12,NULL,8,'2026-12-01 09:27:49'),(50,13,5,1,500.00,'Devolución de la garantía de la reserva de salón #10',NULL,10,NULL,7,'2026-12-04 20:05:29'),(51,13,5,1,500.00,'Devolución de la garantía de la reserva de salón #12',NULL,12,NULL,8,'2026-12-04 20:05:33');
/*!40000 ALTER TABLE `movimientos_caja` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `paquete_productos`
--

DROP TABLE IF EXISTS `paquete_productos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `paquete_productos` (
  `paquete_id` int NOT NULL,
  `producto_id` int NOT NULL,
  `cantidad` int NOT NULL DEFAULT '1',
  PRIMARY KEY (`paquete_id`,`producto_id`),
  KEY `fk_paqprod_producto` (`producto_id`),
  CONSTRAINT `fk_paqprod_paquete` FOREIGN KEY (`paquete_id`) REFERENCES `paquetes` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_paqprod_producto` FOREIGN KEY (`producto_id`) REFERENCES `productos` (`id`),
  CONSTRAINT `chk_paqprod_cantidad` CHECK ((`cantidad` >= 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `paquete_productos`
--

LOCK TABLES `paquete_productos` WRITE;
/*!40000 ALTER TABLE `paquete_productos` DISABLE KEYS */;
INSERT INTO `paquete_productos` VALUES (1,2,1),(2,3,1);
/*!40000 ALTER TABLE `paquete_productos` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `paquetes`
--

DROP TABLE IF EXISTS `paquetes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `paquetes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `descripcion` varchar(255) DEFAULT NULL,
  `personas_cubre` int NOT NULL DEFAULT '1',
  `activo` tinyint(1) NOT NULL DEFAULT '0',
  `imagen_url` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_paquetes_nombre` (`nombre`),
  CONSTRAINT `chk_paquetes_personas` CHECK ((`personas_cubre` >= 1))
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `paquetes`
--

LOCK TABLES `paquetes` WRITE;
/*!40000 ALTER TABLE `paquetes` DISABLE KEYS */;
INSERT INTO `paquetes` VALUES (1,'Paquete Pizza Especial','Pizza con ingredientes especiales',4,1,'/uploads/paquetes/dd837c0dada716cc8e2ee97d16c37cfd.webp'),(2,'Paquete Hamburguesa clasica','Hamburguesa clásica individual con refresco y papas',1,1,'/uploads/paquetes/4470e902b47afa71dfaf3c3544f9377f.webp');
/*!40000 ALTER TABLE `paquetes` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pedido_detalle_ingredientes`
--

DROP TABLE IF EXISTS `pedido_detalle_ingredientes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `pedido_detalle_ingredientes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `pedido_detalle_id` int NOT NULL,
  `ingrediente_id` int NOT NULL,
  `accion` enum('quitar','agregar') NOT NULL,
  `precio_cobrado` decimal(10,2) NOT NULL DEFAULT '0.00',
  PRIMARY KEY (`id`),
  KEY `pedido_detalle_id` (`pedido_detalle_id`),
  KEY `ingrediente_id` (`ingrediente_id`),
  CONSTRAINT `pedido_detalle_ingredientes_ibfk_1` FOREIGN KEY (`pedido_detalle_id`) REFERENCES `pedido_detalles` (`id`),
  CONSTRAINT `pedido_detalle_ingredientes_ibfk_2` FOREIGN KEY (`ingrediente_id`) REFERENCES `ingredientes` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=13 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pedido_detalle_ingredientes`
--

LOCK TABLES `pedido_detalle_ingredientes` WRITE;
/*!40000 ALTER TABLE `pedido_detalle_ingredientes` DISABLE KEYS */;
INSERT INTO `pedido_detalle_ingredientes` VALUES (1,5,7,'agregar',15.00),(2,9,7,'agregar',15.00),(3,16,4,'quitar',0.00),(4,16,7,'agregar',15.00),(5,18,5,'quitar',0.00),(6,18,6,'quitar',0.00),(7,18,7,'agregar',15.00),(8,21,4,'quitar',0.00),(9,21,7,'agregar',15.00),(10,26,7,'agregar',15.00),(11,30,10,'quitar',0.00),(12,31,12,'agregar',10.00);
/*!40000 ALTER TABLE `pedido_detalle_ingredientes` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pedido_detalles`
--

DROP TABLE IF EXISTS `pedido_detalles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `pedido_detalles` (
  `id` int NOT NULL AUTO_INCREMENT,
  `pedido_id` int NOT NULL,
  `producto_id` int NOT NULL,
  `cantidad` int NOT NULL DEFAULT '1',
  `precio_unitario` decimal(10,2) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `pedido_id` (`pedido_id`),
  KEY `producto_id` (`producto_id`),
  CONSTRAINT `pedido_detalles_ibfk_1` FOREIGN KEY (`pedido_id`) REFERENCES `pedidos` (`id`),
  CONSTRAINT `pedido_detalles_ibfk_2` FOREIGN KEY (`producto_id`) REFERENCES `productos` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=32 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pedido_detalles`
--

LOCK TABLES `pedido_detalles` WRITE;
/*!40000 ALTER TABLE `pedido_detalles` DISABLE KEYS */;
INSERT INTO `pedido_detalles` VALUES (1,1,2,1,110.00),(2,2,2,1,110.00),(3,3,1,1,60.00),(4,4,1,1,60.00),(5,4,2,1,110.00),(6,5,2,1,110.00),(7,5,1,1,60.00),(8,6,2,1,110.00),(9,7,2,1,110.00),(10,8,1,1,60.00),(11,9,1,1,60.00),(12,10,1,1,60.00),(13,11,1,1,60.00),(14,12,1,1,60.00),(15,13,1,1,60.00),(16,14,2,1,110.00),(17,15,1,1,60.00),(18,15,2,1,110.00),(19,16,1,1,60.00),(20,17,1,1,60.00),(21,17,2,1,110.00),(22,18,1,1,60.00),(23,19,1,1,60.00),(24,19,2,1,110.00),(25,20,4,1,40.00),(26,21,7,1,119.97),(27,22,4,1,40.00),(28,22,6,1,70.00),(29,23,4,1,40.00),(30,24,3,1,40.00),(31,24,5,1,30.00);
/*!40000 ALTER TABLE `pedido_detalles` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `pedidos`
--

DROP TABLE IF EXISTS `pedidos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `pedidos` (
  `id` int NOT NULL AUTO_INCREMENT,
  `sesion_caja_id` int NOT NULL,
  `tipo_pedido_id` tinyint NOT NULL,
  `mesa_id` int DEFAULT NULL,
  `nombre_cliente` varchar(100) NOT NULL,
  `estado_id` tinyint NOT NULL DEFAULT '1',
  `creado_en` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `entregado_en` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_cola` (`estado_id`,`creado_en`),
  KEY `sesion_caja_id` (`sesion_caja_id`),
  KEY `tipo_pedido_id` (`tipo_pedido_id`),
  KEY `mesa_id` (`mesa_id`),
  CONSTRAINT `pedidos_ibfk_1` FOREIGN KEY (`sesion_caja_id`) REFERENCES `sesiones_caja` (`id`),
  CONSTRAINT `pedidos_ibfk_2` FOREIGN KEY (`tipo_pedido_id`) REFERENCES `tipos_pedido` (`id`),
  CONSTRAINT `pedidos_ibfk_3` FOREIGN KEY (`mesa_id`) REFERENCES `mesas` (`id`),
  CONSTRAINT `pedidos_ibfk_4` FOREIGN KEY (`estado_id`) REFERENCES `estados_pedido` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=25 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `pedidos`
--

LOCK TABLES `pedidos` WRITE;
/*!40000 ALTER TABLE `pedidos` DISABLE KEYS */;
INSERT INTO `pedidos` VALUES (1,2,1,1,'Diego Berlin',3,'2026-10-21 18:50:54','2026-10-21 19:29:11'),(2,2,1,1,'Cristian',3,'2026-10-21 19:21:58','2026-10-22 11:02:22'),(3,2,1,2,'Leo',3,'2026-10-21 19:22:33','2026-10-22 11:02:24'),(4,2,1,1,'Alexis',3,'2026-10-22 11:01:48','2026-11-03 17:17:44'),(5,2,1,1,'Jin Kasama',3,'2026-11-03 17:20:19','2026-11-03 17:20:37'),(6,2,1,1,'Dio Brando',3,'2026-11-03 17:22:12','2026-11-17 18:13:58'),(7,2,1,2,'Eren Jeager',3,'2026-11-03 17:35:56','2026-11-17 18:13:57'),(8,2,1,1,'Leo',4,'2026-11-04 18:35:39',NULL),(9,2,1,1,'Ghostface',3,'2026-11-04 18:39:43','2026-11-17 18:13:55'),(10,3,1,1,'Art',3,'2026-11-04 18:54:46','2026-11-17 18:13:54'),(11,4,1,1,'Jhon',3,'2026-11-04 19:05:01','2026-11-17 18:13:53'),(12,4,1,2,'Clair',3,'2026-11-04 19:05:31','2026-11-17 18:13:52'),(13,4,1,7,'Jeff',3,'2026-11-04 19:05:59','2026-11-17 18:13:50'),(14,5,1,1,'Ana',3,'2026-11-05 10:24:48','2026-11-17 18:13:48'),(15,5,1,3,'Jhon',3,'2026-11-05 10:25:25','2026-11-17 18:13:45'),(16,5,1,1,'Ana',3,'2026-11-05 10:31:51','2026-11-17 18:13:42'),(17,5,1,1,'Luis',3,'2026-11-09 10:32:59','2026-11-09 10:34:20'),(18,5,1,1,'Luis',3,'2026-11-09 10:33:34','2026-11-09 10:34:22'),(19,5,1,1,'Luis',3,'2026-11-20 17:53:51','2026-11-23 19:47:21'),(20,11,1,1,'Yahir',3,'2026-11-24 20:00:00','2026-12-01 09:30:57'),(21,11,1,1,'Lolis',3,'2026-11-24 20:08:46','2026-12-01 09:30:58'),(22,11,1,1,'Lolis',3,'2026-11-24 20:09:41','2026-12-01 09:31:01'),(23,11,1,1,'Carlos',3,'2026-11-24 20:11:31','2026-12-01 09:31:03'),(24,11,1,1,'Carlos',3,'2026-11-24 20:11:56','2026-12-01 09:31:05');
/*!40000 ALTER TABLE `pedidos` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `producto_ingredientes`
--

DROP TABLE IF EXISTS `producto_ingredientes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `producto_ingredientes` (
  `producto_id` int NOT NULL,
  `ingrediente_id` int NOT NULL,
  `es_fijo` tinyint NOT NULL DEFAULT '0',
  `incluido_por_defecto` tinyint NOT NULL DEFAULT '1',
  PRIMARY KEY (`producto_id`,`ingrediente_id`),
  KEY `ingrediente_id` (`ingrediente_id`),
  CONSTRAINT `producto_ingredientes_ibfk_1` FOREIGN KEY (`producto_id`) REFERENCES `productos` (`id`),
  CONSTRAINT `producto_ingredientes_ibfk_2` FOREIGN KEY (`ingrediente_id`) REFERENCES `ingredientes` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `producto_ingredientes`
--

LOCK TABLES `producto_ingredientes` WRITE;
/*!40000 ALTER TABLE `producto_ingredientes` DISABLE KEYS */;
INSERT INTO `producto_ingredientes` VALUES (1,1,0,1),(2,2,1,1),(2,3,1,1),(2,4,0,1),(2,5,0,1),(2,6,0,1),(2,7,0,0),(3,8,1,1),(3,9,1,1),(3,10,0,1),(3,11,1,1),(4,13,0,1),(5,12,0,0),(6,13,1,1),(7,2,1,1),(7,3,1,1),(7,7,0,0),(7,14,1,1),(7,15,1,1);
/*!40000 ALTER TABLE `producto_ingredientes` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `productos`
--

DROP TABLE IF EXISTS `productos`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `productos` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `categoria_id` int NOT NULL,
  `precio` decimal(10,2) NOT NULL,
  `activo` tinyint NOT NULL DEFAULT '1',
  `vigente_desde` date DEFAULT NULL,
  `vigente_hasta` date DEFAULT NULL,
  `imagen_url` varchar(255) DEFAULT NULL,
  `descripcion` varchar(255) DEFAULT NULL,
  `es_temporada` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `categoria_id` (`categoria_id`),
  CONSTRAINT `productos_ibfk_1` FOREIGN KEY (`categoria_id`) REFERENCES `categorias` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `productos`
--

LOCK TABLES `productos` WRITE;
/*!40000 ALTER TABLE `productos` DISABLE KEYS */;
INSERT INTO `productos` VALUES (1,'Latte',1,60.00,1,'2026-11-05','2027-02-06','/uploads/productos/7ec69e4d97b06702ceeaa30ba8ea4f42.webp',NULL,1),(2,'Especial',2,110.00,1,'2026-11-05','2027-01-30','/uploads/productos/7deb7ab3fe2c393edadb288c49f62de6.webp',NULL,1),(3,'Hamburguesa(clásica)',3,40.00,1,NULL,NULL,'/uploads/productos/91d4e1bda8a99b1d5a9e764692358f5a.webp','hamburguesa con: lechuga, jitomate y cebolla',0),(4,'Alitas BBQ',4,40.00,1,NULL,NULL,'/uploads/productos/df747689500f4e5ef309cc7fb5337fbe.webp','Alitas en salsa BBQ',0),(5,'Coca-cola',5,30.00,1,NULL,NULL,'/uploads/productos/a8ad82ef96ae9a691c837614d07d979a.webp','Vaso de coca-cola con hielo',0),(6,'Boneless (Clasicos)',6,70.00,1,NULL,NULL,'/uploads/productos/fc7c5a88e20cc75b86ad9d5152126cde.webp','Sin salsas',0),(7,'Hawaiana',2,119.97,1,NULL,NULL,'/uploads/productos/3e58c69423da4ae3f5258ef5148bcfd6.webp','Pizza con pina, jamón y queso',0);
/*!40000 ALTER TABLE `productos` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `rentas_inflable`
--

DROP TABLE IF EXISTS `rentas_inflable`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `rentas_inflable` (
  `id` int NOT NULL AUTO_INCREMENT,
  `inflable_id` int NOT NULL,
  `cliente_id` int NOT NULL,
  `user_id` int NOT NULL,
  `fecha_renta` date NOT NULL,
  `direccion_entrega` varchar(255) NOT NULL,
  `monto` decimal(10,2) NOT NULL,
  `garantia_id` int DEFAULT NULL,
  `estado_reserva_id` tinyint NOT NULL DEFAULT '1',
  `acepto_terminos` tinyint NOT NULL DEFAULT '0',
  `contrato_pdf` varchar(255) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_inflable_fecha` (`inflable_id`,`fecha_renta`),
  KEY `cliente_id` (`cliente_id`),
  KEY `user_id` (`user_id`),
  KEY `garantia_id` (`garantia_id`),
  KEY `estado_reserva_id` (`estado_reserva_id`),
  CONSTRAINT `rentas_inflable_ibfk_1` FOREIGN KEY (`inflable_id`) REFERENCES `inflables` (`id`),
  CONSTRAINT `rentas_inflable_ibfk_2` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`),
  CONSTRAINT `rentas_inflable_ibfk_3` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`),
  CONSTRAINT `rentas_inflable_ibfk_4` FOREIGN KEY (`garantia_id`) REFERENCES `garantias` (`id`),
  CONSTRAINT `rentas_inflable_ibfk_5` FOREIGN KEY (`estado_reserva_id`) REFERENCES `estados_reserva` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `rentas_inflable`
--

LOCK TABLES `rentas_inflable` WRITE;
/*!40000 ALTER TABLE `rentas_inflable` DISABLE KEYS */;
INSERT INTO `rentas_inflable` VALUES (1,1,7,2,'2026-11-20','Calle lazaro cardenas no2 colonia centro casa de dos pisos',1400.00,5,1,1,'renta-1.pdf','2026-11-19 17:53:37'),(2,2,8,2,'2026-11-20','Calle lazaro cardenas no2 colonia centro casa de dos pisos',1700.00,NULL,3,1,'renta-2.pdf','2026-11-19 17:56:50'),(3,1,9,5,'2026-11-22','Calle lazaro cardenas no2 colonia centro casa de dos pisos',1400.00,6,1,1,'renta-3.pdf','2026-11-20 18:11:28'),(4,2,3,5,'2026-11-24','Calle lazaro cardenas no2 colonia centro casa de dos pisos',1700.00,NULL,1,1,'renta-4.pdf','2026-11-23 08:40:07'),(5,1,11,2,'2026-11-27','Calle lazaro cardenas no2 colonia centro casa de dos pisos',1400.00,NULL,1,1,'renta-5.pdf','2026-11-26 10:55:24'),(6,2,3,1,'2026-12-02','Calle lazaro cardenas no2 colonia centro casa de dos pisos',1700.00,NULL,1,1,'renta-6.pdf','2026-12-01 20:01:38'),(7,6,13,1,'2026-12-05','Calle lazaro cardenas no2 colonia centro casa de dos pisos',1200.00,NULL,1,1,'renta-7.pdf','2026-12-03 18:08:39');
/*!40000 ALTER TABLE `rentas_inflable` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `reserva_salon_detalles`
--

DROP TABLE IF EXISTS `reserva_salon_detalles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `reserva_salon_detalles` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reserva_salon_id` int NOT NULL,
  `producto_id` int NOT NULL,
  `cantidad` int NOT NULL,
  `precio_unitario` decimal(10,2) NOT NULL,
  `estado_id` tinyint NOT NULL DEFAULT '1',
  `reserva_paquete_id` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `reserva_salon_id` (`reserva_salon_id`),
  KEY `producto_id` (`producto_id`),
  KEY `estado_id` (`estado_id`),
  KEY `fk_detalles_paquete` (`reserva_paquete_id`),
  CONSTRAINT `fk_detalles_paquete` FOREIGN KEY (`reserva_paquete_id`) REFERENCES `reserva_salon_paquetes` (`id`),
  CONSTRAINT `reserva_salon_detalles_ibfk_1` FOREIGN KEY (`reserva_salon_id`) REFERENCES `reservas_salon` (`id`),
  CONSTRAINT `reserva_salon_detalles_ibfk_2` FOREIGN KEY (`producto_id`) REFERENCES `productos` (`id`),
  CONSTRAINT `reserva_salon_detalles_ibfk_3` FOREIGN KEY (`estado_id`) REFERENCES `estados_pedido` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=11 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `reserva_salon_detalles`
--

LOCK TABLES `reserva_salon_detalles` WRITE;
/*!40000 ALTER TABLE `reserva_salon_detalles` DISABLE KEYS */;
INSERT INTO `reserva_salon_detalles` VALUES (1,4,1,10,60.00,4,NULL),(2,4,2,10,110.00,4,NULL),(3,6,1,10,60.00,4,NULL),(4,6,2,10,110.00,4,NULL),(5,3,1,10,60.00,3,NULL),(6,3,2,10,110.00,3,NULL),(7,10,1,30,60.00,1,NULL),(8,10,2,30,110.00,1,NULL),(9,11,2,75,110.00,1,1),(10,12,3,289,40.00,3,2);
/*!40000 ALTER TABLE `reserva_salon_detalles` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `reserva_salon_inflables`
--

DROP TABLE IF EXISTS `reserva_salon_inflables`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `reserva_salon_inflables` (
  `reserva_salon_id` int NOT NULL,
  `inflable_id` int NOT NULL,
  PRIMARY KEY (`reserva_salon_id`,`inflable_id`),
  KEY `inflable_id` (`inflable_id`),
  CONSTRAINT `reserva_salon_inflables_ibfk_1` FOREIGN KEY (`reserva_salon_id`) REFERENCES `reservas_salon` (`id`),
  CONSTRAINT `reserva_salon_inflables_ibfk_2` FOREIGN KEY (`inflable_id`) REFERENCES `inflables` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `reserva_salon_inflables`
--

LOCK TABLES `reserva_salon_inflables` WRITE;
/*!40000 ALTER TABLE `reserva_salon_inflables` DISABLE KEYS */;
INSERT INTO `reserva_salon_inflables` VALUES (10,1),(11,1),(13,4),(14,5),(15,5);
/*!40000 ALTER TABLE `reserva_salon_inflables` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `reserva_salon_paquetes`
--

DROP TABLE IF EXISTS `reserva_salon_paquetes`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `reserva_salon_paquetes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reserva_salon_id` int NOT NULL,
  `paquete_id` int NOT NULL,
  `cantidad` int NOT NULL,
  `personas_cubre` int NOT NULL,
  `cancelado` tinyint(1) NOT NULL DEFAULT '0',
  `creado_en` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_rsp_reserva` (`reserva_salon_id`),
  KEY `fk_rsp_paquete` (`paquete_id`),
  CONSTRAINT `fk_rsp_paquete` FOREIGN KEY (`paquete_id`) REFERENCES `paquetes` (`id`),
  CONSTRAINT `fk_rsp_reserva` FOREIGN KEY (`reserva_salon_id`) REFERENCES `reservas_salon` (`id`),
  CONSTRAINT `chk_rsp_cantidad` CHECK ((`cantidad` >= 1)),
  CONSTRAINT `chk_rsp_personas` CHECK ((`personas_cubre` >= 1))
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `reserva_salon_paquetes`
--

LOCK TABLES `reserva_salon_paquetes` WRITE;
/*!40000 ALTER TABLE `reserva_salon_paquetes` DISABLE KEYS */;
INSERT INTO `reserva_salon_paquetes` VALUES (1,11,1,75,4,0,'2026-11-23 19:43:43'),(2,12,2,289,1,0,'2026-11-30 18:58:56');
/*!40000 ALTER TABLE `reserva_salon_paquetes` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `reservas_salon`
--

DROP TABLE IF EXISTS `reservas_salon`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `reservas_salon` (
  `id` int NOT NULL AUTO_INCREMENT,
  `salon_id` int NOT NULL,
  `cliente_id` int NOT NULL,
  `user_id` int NOT NULL,
  `fecha_evento` date NOT NULL,
  `hora_inicio` time NOT NULL,
  `hora_fin` time NOT NULL,
  `num_personas` int NOT NULL,
  `con_alimentos` tinyint NOT NULL DEFAULT '0',
  `es_fiesta_menores` tinyint NOT NULL DEFAULT '0',
  `adulto_responsable` varchar(100) DEFAULT NULL,
  `monto_renta` decimal(10,2) NOT NULL,
  `garantia_id` int DEFAULT NULL,
  `estado_reserva_id` tinyint NOT NULL DEFAULT '1',
  `acepto_terminos` tinyint NOT NULL DEFAULT '0',
  `contrato_pdf` varchar(255) DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_salon_fecha` (`salon_id`,`fecha_evento`),
  KEY `cliente_id` (`cliente_id`),
  KEY `user_id` (`user_id`),
  KEY `garantia_id` (`garantia_id`),
  KEY `estado_reserva_id` (`estado_reserva_id`),
  CONSTRAINT `reservas_salon_ibfk_1` FOREIGN KEY (`salon_id`) REFERENCES `salones` (`id`),
  CONSTRAINT `reservas_salon_ibfk_2` FOREIGN KEY (`cliente_id`) REFERENCES `clientes` (`id`),
  CONSTRAINT `reservas_salon_ibfk_3` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`),
  CONSTRAINT `reservas_salon_ibfk_4` FOREIGN KEY (`garantia_id`) REFERENCES `garantias` (`id`),
  CONSTRAINT `reservas_salon_ibfk_5` FOREIGN KEY (`estado_reserva_id`) REFERENCES `estados_reserva` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=16 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `reservas_salon`
--

LOCK TABLES `reservas_salon` WRITE;
/*!40000 ALTER TABLE `reservas_salon` DISABLE KEYS */;
INSERT INTO `reservas_salon` VALUES (1,1,1,1,'2026-11-19','17:45:00','17:46:00',39,0,1,'Raúl Jiménez',1500.00,NULL,4,1,'contrato-1.pdf','2026-11-17 17:47:02'),(2,1,2,1,'2026-11-19','18:00:00','19:50:00',28,1,0,NULL,1500.00,3,4,1,'contrato-2.pdf','2026-11-17 17:49:42'),(3,1,3,1,'2026-11-18','18:00:00','19:00:00',30,1,0,NULL,1500.00,1,4,1,'contrato-3.pdf','2026-11-17 17:51:29'),(4,1,4,1,'2026-11-20','18:00:00','20:00:00',29,1,0,NULL,1500.00,2,4,1,'contrato-4.pdf','2026-11-17 18:04:34'),(5,1,5,5,'2026-11-21','17:10:00','22:10:00',28,0,0,NULL,1500.00,NULL,4,1,'contrato-5.pdf','2026-11-18 17:10:39'),(6,1,3,5,'2026-11-20','17:23:00','17:24:00',23,1,0,NULL,1500.00,NULL,4,1,'contrato-6.pdf','2026-11-18 17:24:05'),(7,1,3,5,'2026-11-19','17:29:00','22:34:00',17,1,0,NULL,1500.00,NULL,4,1,'contrato-7.pdf','2026-11-18 17:30:57'),(8,1,6,5,'2026-11-21','18:52:00','23:57:00',30,0,1,'Xiomara',1500.00,4,3,1,'contrato-8.pdf','2026-11-18 17:52:13'),(9,1,2,5,'2026-11-20','17:54:00','23:54:00',6,0,0,NULL,1500.00,NULL,3,1,'contrato-9.pdf','2026-11-18 17:54:41'),(10,2,3,5,'2026-11-25','08:20:00','20:20:00',300,1,0,NULL,4000.00,7,1,1,'contrato-10.pdf','2026-11-23 08:25:26'),(11,2,10,5,'2026-11-26','07:41:00','19:41:00',300,1,0,NULL,4000.00,NULL,1,1,'contrato-11.pdf','2026-11-23 19:41:50'),(12,2,3,5,'2026-12-01','18:56:00','19:02:00',289,1,0,NULL,4000.00,8,1,1,'contrato-12.pdf','2026-11-30 18:57:46'),(13,1,10,1,'2026-12-05','08:52:00','20:52:00',44,0,0,NULL,1500.00,NULL,1,1,'contrato-13.pdf','2026-12-01 20:53:13'),(14,3,12,1,'2026-12-08','08:53:00','20:53:00',500,0,0,NULL,5500.00,NULL,1,1,'contrato-14.pdf','2026-12-01 20:54:10'),(15,3,14,1,'2026-12-05','07:42:00','19:42:00',1000,0,0,NULL,5500.00,NULL,1,1,'contrato-15.pdf','2026-12-04 19:42:52');
/*!40000 ALTER TABLE `reservas_salon` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `roles`
--

DROP TABLE IF EXISTS `roles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `roles` (
  `id` tinyint NOT NULL AUTO_INCREMENT,
  `nombre` varchar(30) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `roles`
--

LOCK TABLES `roles` WRITE;
/*!40000 ALTER TABLE `roles` DISABLE KEYS */;
INSERT INTO `roles` VALUES (1,'admin'),(2,'cajero'),(3,'cocina'),(4,'limpieza');
/*!40000 ALTER TABLE `roles` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `salones`
--

DROP TABLE IF EXISTS `salones`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `salones` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(60) NOT NULL,
  `tamano_id` tinyint NOT NULL,
  `capacidad_maxima` int NOT NULL,
  `precio_base` decimal(10,2) NOT NULL,
  `estado_id` tinyint NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`),
  KEY `tamano_id` (`tamano_id`),
  KEY `estado_id` (`estado_id`),
  CONSTRAINT `salones_ibfk_1` FOREIGN KEY (`tamano_id`) REFERENCES `tamanos_salon` (`id`),
  CONSTRAINT `salones_ibfk_2` FOREIGN KEY (`estado_id`) REFERENCES `estados_recurso` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `salones`
--

LOCK TABLES `salones` WRITE;
/*!40000 ALTER TABLE `salones` DISABLE KEYS */;
INSERT INTO `salones` VALUES (1,'Salon Aurora',1,50,1500.00,1),(2,'Salon Kalona',2,300,4000.00,1),(3,'Salon Azura',3,1000,5500.00,1);
/*!40000 ALTER TABLE `salones` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `sesiones_caja`
--

DROP TABLE IF EXISTS `sesiones_caja`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `sesiones_caja` (
  `id` int NOT NULL AUTO_INCREMENT,
  `caja_id` int NOT NULL,
  `user_id` int NOT NULL,
  `abierta_en` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `fondo_inicial` decimal(10,2) NOT NULL,
  `cerrada_en` datetime DEFAULT NULL,
  `efectivo_contado` decimal(10,2) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `caja_id` (`caja_id`),
  KEY `user_id` (`user_id`),
  CONSTRAINT `sesiones_caja_ibfk_1` FOREIGN KEY (`caja_id`) REFERENCES `cajas` (`id`),
  CONSTRAINT `sesiones_caja_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=15 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `sesiones_caja`
--

LOCK TABLES `sesiones_caja` WRITE;
/*!40000 ALTER TABLE `sesiones_caja` DISABLE KEYS */;
INSERT INTO `sesiones_caja` VALUES (2,1,2,'2026-10-21 23:01:27',500.00,'2026-11-04 18:42:45',1245.00),(3,1,2,'2026-11-04 18:54:32',200.00,'2026-11-04 18:55:52',200.00),(4,1,2,'2026-11-04 19:04:38',200.00,'2026-11-04 19:09:26',380.00),(5,1,2,'2026-11-05 10:21:22',200.00,'2026-12-05 02:00:38',815.00),(6,2,5,'2026-11-17 18:30:54',200.00,'2026-11-17 18:40:26',1700.00),(7,2,5,'2026-11-17 18:50:20',200.00,'2026-12-05 02:04:01',NULL),(8,3,2,'2026-11-19 00:03:36',200.00,'2026-11-20 17:56:56',700.00),(9,3,5,'2026-11-20 18:08:02',500.00,'2026-11-20 18:15:28',700.00),(10,3,5,'2026-11-23 08:38:44',500.00,'2026-11-23 18:39:42',500.00),(11,1,2,'2026-11-24 19:12:34',200.00,'2026-12-05 02:04:01',NULL),(12,3,2,'2026-11-26 10:52:56',500.00,'2026-12-05 02:04:01',NULL),(13,2,7,'2026-12-04 20:05:19',500.00,'2026-12-04 20:06:26',500.00),(14,3,5,'2026-12-04 20:06:50',1000.00,'2026-12-04 20:07:12',1000.00);
/*!40000 ALTER TABLE `sesiones_caja` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `tamanos_salon`
--

DROP TABLE IF EXISTS `tamanos_salon`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tamanos_salon` (
  `id` tinyint NOT NULL AUTO_INCREMENT,
  `nombre` varchar(20) NOT NULL,
  `max_inflables` tinyint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `tamanos_salon`
--

LOCK TABLES `tamanos_salon` WRITE;
/*!40000 ALTER TABLE `tamanos_salon` DISABLE KEYS */;
INSERT INTO `tamanos_salon` VALUES (1,'Chico',1),(2,'Mediano',1),(3,'Grande',2);
/*!40000 ALTER TABLE `tamanos_salon` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `tipos_movimiento`
--

DROP TABLE IF EXISTS `tipos_movimiento`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tipos_movimiento` (
  `id` tinyint NOT NULL AUTO_INCREMENT,
  `nombre` varchar(40) NOT NULL,
  `signo` tinyint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB AUTO_INCREMENT=7 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `tipos_movimiento`
--

LOCK TABLES `tipos_movimiento` WRITE;
/*!40000 ALTER TABLE `tipos_movimiento` DISABLE KEYS */;
INSERT INTO `tipos_movimiento` VALUES (1,'Venta',1),(2,'Garantía recibida',1),(3,'Ingreso extra',1),(4,'Devolución',-1),(5,'Devolución de garantía',-1),(6,'Préstamo o gasto',-1);
/*!40000 ALTER TABLE `tipos_movimiento` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `tipos_pedido`
--

DROP TABLE IF EXISTS `tipos_pedido`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tipos_pedido` (
  `id` tinyint NOT NULL AUTO_INCREMENT,
  `nombre` varchar(30) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `tipos_pedido`
--

LOCK TABLES `tipos_pedido` WRITE;
/*!40000 ALTER TABLE `tipos_pedido` DISABLE KEYS */;
INSERT INTO `tipos_pedido` VALUES (1,'Local'),(2,'Para llevar');
/*!40000 ALTER TABLE `tipos_pedido` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `users`
--

DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `email` varchar(150) NOT NULL,
  `password` varchar(255) NOT NULL,
  `role_id` tinyint NOT NULL,
  `activo` tinyint NOT NULL DEFAULT '1',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  KEY `role_id` (`role_id`),
  CONSTRAINT `users_ibfk_1` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `users`
--

LOCK TABLES `users` WRITE;
/*!40000 ALTER TABLE `users` DISABLE KEYS */;
INSERT INTO `users` VALUES (1,'Juanito','juanito@adminparty.com','$2b$08$EgCa/Y6baFtJVXYSstfsi.23zPvPSlNErtM0Xs8M96yAxX.fMv.Ie',1,1,'2026-10-20 23:24:41'),(2,'Rosita','rosita@party.com','$2b$08$13GB/SjyEJhnK7BKLFwcaOZgmumEboBRunAoqXRudghOCW2Wdy7ta',2,1,'2026-10-21 03:45:58'),(3,'Jorge','jorge@party.com','$2b$08$26XNnYlKc.h60b3MAXD.0OW//dON/P0TXdojGQK/J8zO10vZFPFPG',3,1,'2026-10-21 23:18:33'),(4,'Luis','chefluis@party.com','$2b$08$tWHQ6sGLkSTrREB6O4U2V.0HtUanfHzTd4cJ5RrwtjjyXMwZz92eq',3,1,'2026-10-22 01:16:49'),(5,'Ximena','ximena@party.com','$2b$08$SGIwZdDtjiCsuRdcGsyEdejVEgL931wPgF1FQ0J4JiIorYtyVVnzG',2,1,'2026-11-03 23:13:18'),(6,'Yahir','yahir@party.com','$2b$08$amUFw109VVwaT56B5Ds8EOD32PVJ4UKSzLC/gcG.TLLKKhRbTERn2',4,1,'2026-12-04 00:39:05'),(7,'Anya','anya@party.com','$2b$08$Xy5ul9vv91IWUNXos53.yefX9apa2uS3bH0YvNw.rVDI42NY0qCIi',2,1,'2026-12-05 01:51:07');
/*!40000 ALTER TABLE `users` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Dumping routines for database 'salon_eventos'
--
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-05  4:15:44
