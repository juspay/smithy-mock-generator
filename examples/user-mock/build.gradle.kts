plugins {
    `java`
    id("software.amazon.smithy.gradle.smithy-base") version "1.2.0"
}

repositories {
    mavenCentral()
}

dependencies {
    smithyBuild("com.juspay.smithy:smithy-mock-generator-plugin:0.0.0")
}
